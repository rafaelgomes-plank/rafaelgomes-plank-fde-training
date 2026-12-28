import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import {
  APICallError,
  type LanguageModel,
  type LanguageModelMiddleware,
  wrapLanguageModel,
} from "ai";

import { CLI_METADATA } from "@/lib/cli-model";
import { query } from "@/lib/db";
import { addUsage, costOf, type Usage } from "@/lib/providers";

// Who a call's cost is charged to, why it ran, and the prompt version it used.
export type TraceContext = {
  tenant: string;
  name: string;
  prompt?: string;
  // The model that failed, when this call is its fallback.
  stoodInFor?: string;
};

type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;
type GenerateResult = Awaited<ReturnType<Model["doGenerate"]>>;
type StreamResult = Awaited<ReturnType<Model["doStream"]>>;
type Part = StreamResult["stream"] extends ReadableStream<infer P> ? P : never;
type ModelUsage = GenerateResult["usage"];
type Metadata = GenerateResult["providerMetadata"];

// Never content: no prompt text, messages, replies or tool data.
export type Trace = TraceContext & {
  model: string;
  usage: Usage;
  dollars: number;
  ms: number;
  error?: string;
};

const store = new AsyncLocalStorage<TraceContext>();

// Every model call inside fn is charged to this context, however deep it runs.
export function withTrace<T>(context: TraceContext, fn: () => T): T {
  return store.run(context, fn);
}

export function traceContext(): TraceContext | undefined {
  return store.getStore();
}

// Logs a failure instead of throwing, so tracing never changes a call's outcome.
export async function recordTrace(trace: Trace): Promise<void> {
  try {
    await query(
      `INSERT INTO traces
         (tenant, name, prompt, model, input, output, cached, dollars, ms, ok, error, stood_in_for)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        trace.tenant,
        trace.name,
        trace.prompt ?? "",
        trace.model,
        trace.usage.input_tokens,
        trace.usage.output_tokens,
        trace.usage.cache_read_tokens ?? 0,
        trace.dollars,
        Math.round(trace.ms),
        trace.error === undefined,
        trace.error ?? null,
        trace.stoodInFor ?? null,
      ],
    );
  } catch (error) {
    console.error(`Couldn't record a trace: ${(error as Error).message}`);
  }
}

function toUsage(usage: ModelUsage | undefined, metadata: Metadata): Usage {
  const result: Usage = { input_tokens: 0, output_tokens: 0 };
  addUsage(result, {
    input_tokens: usage?.inputTokens.total ?? 0,
    output_tokens: usage?.outputTokens.total ?? 0,
    cache_read_tokens: usage?.inputTokens.cacheRead,
    cache_write_tokens: usage?.inputTokens.cacheWrite,
  });
  const cost = metadata?.[CLI_METADATA]?.costUsd;
  if (typeof cost === "number") result.cost_usd = cost;
  return result;
}

// Fails like a provider that is down, so callers can't tell the difference.
export class SimulatedOutage extends APICallError {
  constructor(model: string) {
    super({
      message: `Simulated outage of ${model}`,
      url: "",
      requestBodyValues: {},
      statusCode: 503,
    });
  }
}

export const CANCELLED = "cancelled";

// The caller left: a plain abort, or Next.js's own for a closed request.
const ABORTS = ["AbortError", "ResponseAborted"];

// What a trace stores of an error: its kind and status, never its message,
// which can quote the prompt or the reply.
export function errorLabel(error: unknown): string {
  if (!(error instanceof Error)) return `thrown ${typeof error}`;
  if (ABORTS.includes(error.name)) return CANCELLED;
  if (error instanceof SimulatedOutage) return error.message;
  const fields = error as { statusCode?: unknown; status?: unknown };
  const status = fields.statusCode ?? fields.status;
  return typeof status === "number" ? `${error.name} ${status}` : error.name;
}

// Records the call once, however its stream ends.
function recorder(context: TraceContext, model: string) {
  const started = performance.now();
  let recorded = false;
  return async (usage: Usage, error?: string) => {
    if (recorded) return;
    recorded = true;
    await recordTrace({
      ...context,
      model,
      usage,
      dollars: costOf(model, usage),
      ms: performance.now() - started,
      error,
    });
  };
}

// The context is read when the call starts: a stream can end after its request's store is gone.
const tracing: LanguageModelMiddleware = {
  specificationVersion: "v4",
  async wrapGenerate({ doGenerate, model }) {
    const context = store.getStore();
    if (!context) return doGenerate();
    const record = recorder(context, model.modelId);
    try {
      const result = await doGenerate();
      await record(toUsage(result.usage, result.providerMetadata));
      return result;
    } catch (error) {
      await record(toUsage(undefined, undefined), errorLabel(error));
      throw error;
    }
  },
  async wrapStream({ doStream, model }) {
    const context = store.getStore();
    if (!context) return doStream();
    const record = recorder(context, model.modelId);
    let result: StreamResult;
    try {
      result = await doStream();
    } catch (error) {
      await record(toUsage(undefined, undefined), errorLabel(error));
      throw error;
    }
    const reader = result.stream.getReader();
    let usage = toUsage(undefined, undefined);
    let failure: string | undefined;
    let finished = false;
    const stream = new ReadableStream<Part>({
      async pull(controller) {
        let read: ReadableStreamReadResult<Part>;
        try {
          read = await reader.read();
        } catch (error) {
          await record(usage, errorLabel(error));
          throw error;
        }
        if (read.done) {
          await record(usage, failure);
          controller.close();
          return;
        }
        const part = read.value;
        if (part.type === "finish") {
          usage = toUsage(part.usage, part.providerMetadata);
          finished = true;
        }
        if (part.type === "error") failure = errorLabel(part.error);
        controller.enqueue(part);
      },
      // A Stop or an abort still spent tokens; a reply that already finished is complete.
      async cancel(reason) {
        await record(usage, finished ? failure : CANCELLED);
        await reader.cancel(reason);
      },
    });
    return { ...result, stream };
  },
};

export function traced(model: Model): Model {
  return wrapLanguageModel({ model, middleware: tracing });
}

export type TraceTotals = { calls: number; failed: number; dollars: number };

// A cancelled call is neither counted nor failed, but its spend is real.
export async function traceTotals(hours: number): Promise<TraceTotals> {
  const [totals] = await query<TraceTotals>(
    `SELECT
       (count(*) FILTER (WHERE error IS DISTINCT FROM $2))::int AS calls,
       (count(*) FILTER (WHERE NOT ok AND error IS DISTINCT FROM $2))::int AS failed,
       coalesce(sum(dollars), 0)::float AS dollars
     FROM traces WHERE created_at > now() - make_interval(hours => $1::int)`,
    [hours, CANCELLED],
  );
  return totals;
}

export type RouteTraces = { calls: number; dollars: number; p95: number };

// What one model's calls cost and took since a moment, without the failed ones.
export async function routeTraces(
  call: { tenant: string; name: string; model: string },
  since: Date,
): Promise<RouteTraces> {
  const [traces] = await query<RouteTraces>(
    `SELECT count(*)::int AS calls,
       coalesce(sum(dollars), 0)::float AS dollars, ${PERCENTILES}
     FROM traces
     WHERE tenant = $1 AND name = $2 AND model = $3 AND ok AND created_at >= $4`,
    [call.tenant, call.name, call.model, since],
  );
  return traces;
}

export type Fallback = { stoodInFor: string; model: string; calls: number };

// The calls that another model answered in place of the first one.
export async function fallbacks(hours: number): Promise<Fallback[]> {
  return query<Fallback>(
    `SELECT stood_in_for AS "stoodInFor", model, count(*)::int AS calls
     FROM traces
     WHERE ok AND stood_in_for IS NOT NULL
       AND created_at > now() - make_interval(hours => $1::int)
     GROUP BY stood_in_for, model ORDER BY calls DESC, stood_in_for, model`,
    [hours],
  );
}

export type TenantSpend = { tenant: string; calls: number; dollars: number };

export type PromptSpend = {
  prompt: string;
  calls: number;
  dollars: number;
  p50: number;
  p95: number;
};

export type TraceRow = {
  at: Date;
  tenant: string;
  name: string;
  prompt: string;
  model: string;
  input: number;
  output: number;
  cached: number;
  dollars: number;
  ms: number;
  ok: boolean;
  error: string | null;
};

export type TraceSummary = {
  calls: number;
  errors: number;
  dollars: number;
  cached: number;
  // Latency in ms: the median and the 95th percentile.
  p50: number;
  p95: number;
  tenants: TenantSpend[];
  prompts: PromptSpend[];
  latest: TraceRow[];
};

export const LATEST_TRACES = 50;

const PERCENTILES = `
  coalesce(percentile_cont(0.5) WITHIN GROUP (ORDER BY ms), 0)::float AS p50,
  coalesce(percentile_cont(0.95) WITHIN GROUP (ORDER BY ms), 0)::float AS p95`;

export async function traceSummary(hours: number): Promise<TraceSummary> {
  const since = [hours];
  const window = `created_at > now() - make_interval(hours => $1::int)`;
  const [[totals], tenants, prompts, latest] = await Promise.all([
    query<Omit<TraceSummary, "tenants" | "prompts" | "latest">>(
      `SELECT count(*)::int AS calls,
         (count(*) FILTER (WHERE NOT ok))::int AS errors,
         coalesce(sum(dollars), 0)::float AS dollars,
         coalesce(sum(cached), 0)::int AS cached, ${PERCENTILES}
       FROM traces WHERE ${window}`,
      since,
    ),
    query<TenantSpend>(
      `SELECT tenant, count(*)::int AS calls, sum(dollars)::float AS dollars
       FROM traces WHERE ${window}
       GROUP BY tenant ORDER BY dollars DESC, tenant`,
      since,
    ),
    query<PromptSpend>(
      `SELECT prompt, count(*)::int AS calls, sum(dollars)::float AS dollars,
         ${PERCENTILES}
       FROM traces WHERE ${window} AND prompt <> ''
       GROUP BY prompt ORDER BY prompt`,
      since,
    ),
    query<TraceRow>(
      `SELECT created_at AS at, tenant, name, prompt, model, input, output,
         cached, dollars, ms, ok, error
       FROM traces WHERE ${window}
       ORDER BY created_at DESC, seq DESC LIMIT ${LATEST_TRACES}`,
      since,
    ),
  ]);
  return { ...totals, tenants, prompts, latest };
}
