import "server-only";

import {
  generateText,
  type LanguageModel,
  type ModelMessage,
  tool as sdkTool,
  type ToolSet,
} from "ai";

import {
  addUsage,
  costOf,
  DEFAULT_MAX_TOKENS,
  runTool,
  type ToolCall,
  type Usage,
} from "@/lib/providers";
import type { Tool, ToolContext, ToolResult } from "@/lib/tool";

export type Limits = { steps: number; dollars: number; seconds: number };

export const DEFAULT_LIMITS: Limits = { steps: 15, dollars: 0.5, seconds: 120 };

export type Stopped = "answered" | "steps" | "dollars" | "time" | "error";

export type AgentEvents = {
  // The model's words between tool calls.
  thought(text: string): void;
  tool(call: ToolCall): void;
};

export type AgentRun = {
  model: LanguageModel;
  system: string;
  task: string;
  tools: Tool[];
  // The tool that ends the task. Without one, only an answer in text does.
  done?: string;
  limits?: Partial<Limits>;
  // Ends the run as "time", such as at the deadline of the agent that started it.
  signal?: AbortSignal;
  on: AgentEvents;
};

export type AgentResult = {
  stopped: Stopped;
  // The final text or the done tool's output, when `stopped` is "answered".
  answer?: string;
  // Why the model call failed, when `stopped` is "error".
  error?: string;
  // The model calls that replied.
  steps: number;
  // With the tokens its tools spent. A call that failed or was aborted reports none.
  usage: Usage;
};

const EXPIRED = Symbol("expired");

// One deadline for the whole run, shared by every model and tool call.
function startClock(seconds: number, parent?: AbortSignal) {
  const controller = new AbortController();
  const deadline = Date.now() + seconds * 1000;
  const expire = () =>
    controller.abort(new Error("The time limit was reached"));
  const timer = setTimeout(expire, seconds * 1000);
  parent?.addEventListener("abort", expire, { once: true });
  const expiry = new Promise<typeof EXPIRED>((resolve) => {
    controller.signal.addEventListener("abort", () => resolve(EXPIRED));
  });
  if (parent?.aborted) expire();
  return {
    signal: controller.signal,
    expired: () => controller.signal.aborted || Date.now() >= deadline,
    race: <T>(work: Promise<T>) => Promise.race([work, expiry]),
    stop: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", expire);
    },
  };
}

type Clock = ReturnType<typeof startClock>;

// Declared without `execute`, so the SDK returns the calls instead of running them.
function declare(tools: Tool[]): ToolSet {
  return Object.fromEntries(
    tools.map(({ name, description, input }) => [
      name,
      sdkTool({ description, inputSchema: input }),
    ]),
  );
}

type Requested = { toolCallId: string; toolName: string; input: unknown };

type Answered = Requested & { result: ToolResult };

// Calls in one step run together, each against the run's deadline.
function runCalls(
  calls: Requested[],
  tools: Tool[],
  clock: Clock,
  on: AgentEvents,
  spend: ToolContext["spend"],
): Promise<Answered[]> {
  return Promise.all(
    calls.map(async ({ toolCallId, toolName, input }) => {
      const raced = await clock.race(
        runTool(tools, toolName, input, { signal: clock.signal, spend }),
      );
      const result: ToolResult =
        raced === EXPIRED
          ? { ok: false, error: `${toolName} ran past the time limit` }
          : raced;
      on.tool({ name: toolName, input, result });
      return { toolCallId, toolName, input, result };
    }),
  );
}

function toolMessage(answered: Answered[]): ModelMessage {
  return {
    role: "tool",
    content: answered.map(({ toolCallId, toolName, result }) => ({
      type: "tool-result",
      toolCallId,
      toolName,
      output: result.ok
        ? { type: "text", value: result.output }
        : { type: "error-text", value: result.error },
    })),
  };
}

// Never throws once the first model call starts: a failed call ends the run as "error".
export async function runAgent({
  model,
  system,
  task,
  tools,
  done,
  limits,
  signal,
  on,
}: AgentRun): Promise<AgentResult> {
  const { steps, dollars, seconds } = { ...DEFAULT_LIMITS, ...limits };
  const modelId = typeof model === "string" ? model : model.modelId;
  const declared = declare(tools);
  const messages: ModelMessage[] = [{ role: "user", content: task }];
  const usage: Usage = { input_tokens: 0, output_tokens: 0 };
  const clock = startClock(seconds, signal);
  let taken = 0;
  const spend = (spent: Usage) => addUsage(usage, spent);
  const end = (
    stopped: Stopped,
    more: Pick<AgentResult, "answer" | "error"> = {},
  ): AgentResult => ({ stopped, steps: taken, usage, ...more });

  const think = () =>
    clock.race(
      generateText({
        model,
        instructions: system,
        messages,
        tools: declared,
        maxOutputTokens: DEFAULT_MAX_TOKENS,
        abortSignal: clock.signal,
      }),
    );

  try {
    while (taken < steps) {
      if (clock.expired()) return end("time");

      let reply: Awaited<ReturnType<typeof think>>;
      try {
        reply = await think();
      } catch (error) {
        if (clock.expired()) return end("time");
        return end("error", { error: (error as Error).message });
      }
      if (reply === EXPIRED) return end("time");

      taken++;
      spend({
        input_tokens: reply.usage.inputTokens ?? 0,
        output_tokens: reply.usage.outputTokens ?? 0,
      });
      if (reply.finishReason === "length") {
        const error = `The model's reply was cut off at ${DEFAULT_MAX_TOKENS} tokens.`;
        return end("error", { error });
      }

      const text = reply.text.trim();
      if (reply.toolCalls.length === 0) {
        if (text) return end("answered", { answer: text });
        const error = `The model sent an empty reply (${reply.finishReason}).`;
        return end("error", { error });
      }
      if (text) on.thought(text);

      // This step's tools still run when its call crossed the dollar limit, so a finished report is kept.
      const answered = await runCalls(reply.toolCalls, tools, clock, on, spend);
      for (const { toolName, result } of answered) {
        if (toolName === done && result.ok) {
          return end("answered", { answer: result.output });
        }
      }
      if (clock.expired()) return end("time");
      if (costOf(modelId, usage) >= dollars) return end("dollars");

      // The SDK answers invalid calls itself; runTool already did, so its message would repeat them.
      messages.push(
        ...reply.responseMessages.filter(({ role }) => role !== "tool"),
        toolMessage(answered),
      );
    }
    return end("steps");
  } finally {
    clock.stop();
  }
}
