import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs, styleText } from "node:util";

import { NoObjectGeneratedError, NoOutputGeneratedError } from "ai";
import { z } from "zod";

import { classify } from "@/lib/classify";
import { closeDatabase, query } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { ANSWER_TRACE, grade, readGolden, stats, type Stats } from "@/lib/eval";
import { ExtractError, inPool } from "@/lib/extract";
import {
  cell,
  evalSource,
  openRenderer,
  readLabels,
  scoreDocument,
} from "@/lib/extract-eval";
import { InvalidTriageError, triage } from "@/lib/intake";
import type { Model } from "@/lib/models";
import { printable } from "@/lib/printable";
import { CHAT_PROMPT, leadingPrompt } from "@/lib/prompts";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import { routeModel, routesFor } from "@/lib/routing";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";
import { type RouteTraces, routeTraces, withTrace } from "@/lib/tracing";

const TENANT = "routes";
const DEFAULT_RUNS = "2";
const MAX_RUNS = 10;
// Rows measured at the same time, and cases within each.
const PARALLEL_ROWS = 4;
const PARALLEL_CASES = 3;

const KEYS = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
} as const;

type Provider = keyof typeof KEYS;

export const IntakeCases = z.array(
  z.object({
    id: z.string().min(1),
    message: z.string().min(1),
    team: z.enum(RequestTeam),
    priority: z.enum(RequestPriority),
  }),
);

// Answers one case with the model, and scores it from 0 to 1.
type Case = (model: Model) => Promise<number>;

async function chatCases(): Promise<Case[]> {
  const judge = routeModel(routesFor("judge")[0]);
  const prompt = await leadingPrompt(CHAT_PROMPT, CUSTOMER_PROMPT);
  return (await readGolden()).map((golden) => async (model) => {
    const run = await grade(golden, prompt, { model, judge }, TENANT);
    if ("error" in run) throw new Error(run.error);
    return run.score;
  });
}

async function extractCases(): Promise<Case[]> {
  const labels = Object.entries(await readLabels());
  const renderer = await openRenderer();
  try {
    return await inPool(
      labels,
      PARALLEL_CASES,
      async ([document, label]): Promise<Case> => {
        const source = await evalSource(renderer, document, label.kind);
        return async (model) => {
          if ((await classify(source, model)) !== label.kind) return 0;
          const { right } = await scoreDocument(source, label, model);
          return right.length / Object.keys(label.expected).length;
        };
      },
    );
  } finally {
    await renderer.close();
  }
}

async function triageCases(): Promise<Case[]> {
  const text = await readFile("content/eval/intake.json", "utf8");
  return IntakeCases.parse(JSON.parse(text)).map(
    ({ message, team, priority }) =>
      async (model) => {
        const got = await triage(message, model);
        return (
          (got.team === team ? 0.5 : 0) + (got.priority === priority ? 0.5 : 0)
        );
      },
  );
}

const TASKS = {
  chat: { trace: ANSWER_TRACE, load: chatCases },
  extract: { trace: "routes.extract", load: extractCases },
  triage: { trace: "routes.triage", load: triageCases },
};

type Task = keyof typeof TASKS;

// The model answered, but with nothing the feature could use.
function isInvalidAnswer(error: unknown): boolean {
  return (
    error instanceof ExtractError ||
    error instanceof InvalidTriageError ||
    NoObjectGeneratedError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error)
  );
}

type Measured = Stats & RouteTraces & { cases: number };

async function measure(
  task: Task,
  route: string,
  cases: Case[],
  since: Date,
): Promise<Measured> {
  const model = routeModel(route);
  const { trace } = TASKS[task];
  const scores = await withTrace({ tenant: TENANT, name: trace }, () =>
    inPool(cases, PARALLEL_CASES, (score) =>
      score(model).catch((error) => {
        if (isInvalidAnswer(error)) return 0;
        throw error;
      }),
    ),
  );
  const traces = await routeTraces(
    { tenant: TENANT, name: trace, model: model.modelId },
    since,
  );
  return { ...stats(scores), ...traces, cases: cases.length };
}

function line(cells: string[]): string {
  return `| ${cells.map((text) => cell(printable(text))).join(" | ")} |`;
}

const COLUMNS = [
  "Task",
  "Route",
  "Score",
  "Deviation",
  "$ per case",
  "p95",
  "Calls",
];

function measures({ mean, deviation, dollars, cases, p95, calls }: Measured) {
  return [
    mean.toFixed(3),
    deviation.toFixed(3),
    `$${(dollars / cases).toFixed(5)}`,
    `${(p95 / 1000).toFixed(1)} s`,
    String(calls),
  ];
}

function note(message: string) {
  console.error(
    styleText("dim", printable(message), { stream: process.stderr }),
  );
}

function fail(message: string) {
  const text = printable(`Error: ${message}`);
  console.error(styleText("red", text, { stream: process.stderr }));
  process.exitCode = 1;
}

function chosen<T extends string>(
  flag: string,
  value: string | undefined,
  allowed: T[],
): T[] {
  if (value === undefined) return allowed;
  const found = allowed.filter((option) => option === value);
  if (found.length > 0) return found;
  throw new Error(`--${flag} must be ${allowed.join(" or ")}, not "${value}"`);
}

function readArgs(argv: string[]) {
  const { values } = parseArgs({
    args: argv,
    options: {
      task: { type: "string" },
      provider: { type: "string" },
      runs: { type: "string", default: DEFAULT_RUNS },
    },
  });
  const runs = Number(values.runs);
  if (!/^\d+$/.test(values.runs) || runs < 1 || runs > MAX_RUNS) {
    throw new Error(
      `--runs must be a whole number from 1 to ${MAX_RUNS}, not "${values.runs}"`,
    );
  }
  return {
    tasks: chosen("task", values.task, Object.keys(TASKS) as Task[]),
    providers: chosen(
      "provider",
      values.provider,
      Object.keys(KEYS) as Provider[],
    ),
    runs,
  };
}

async function run(argv: string[]) {
  const { tasks, providers, runs } = readArgs(argv);
  // The database's clock, which also dates the traces.
  const [{ since }] = await query<{ since: Date }>("SELECT now() AS since");
  const rows = tasks.flatMap((task) => {
    let loading: Promise<Case[]> | undefined;
    const load = () => (loading ??= TASKS[task].load());
    return providers.flatMap((provider) =>
      ["small", "large"].map((size) => ({
        task,
        provider,
        route: `${provider}/${size}`,
        load,
      })),
    );
  });
  const lines = await inPool(
    rows,
    PARALLEL_ROWS,
    async ({ task, provider, route, load }) => {
      if (!getEnv()[KEYS[provider]])
        return line([task, route, "no key", "", "", "", ""]);
      try {
        const cases = await load();
        const repeated = Array.from({ length: runs }, () => cases).flat();
        const measured = await measure(task, route, repeated, since);
        note(`${task} on ${route}: ${measured.cases} scores`);
        return line([task, route, ...measures(measured)]);
      } catch (error) {
        process.exitCode = 1;
        const failed = `failed: ${(error as Error).message}`;
        return line([task, route, failed, "", "", "", ""]);
      }
    },
  );
  console.log(
    [line(COLUMNS), line(COLUMNS.map(() => "---")), ...lines].join("\n"),
  );
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  await run(argv).catch((error: Error) => fail(error.message));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  void main().finally(closeDatabase);
}
