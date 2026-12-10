import "server-only";

import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";

import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

import { getClaudeCliEnv, getEnv } from "@/lib/env";

// USD per million tokens, as published by the vendor.
export type Price = { input: number; output: number };

export type Model = { id: string; price?: Price };

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

export type Effort = (typeof EFFORTS)[number];

export type Message = { role: "user" | "assistant"; content: string };

export type Completion = {
  model?: string;
  system?: string;
  messages: Message[];
  maxTokens?: number;
  effort?: Effort;
  stopSequences?: string[];
  temperature?: number;
  topP?: number;
};

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  // What the turn would cost at API prices, when the provider reports it.
  cost_usd?: number;
};

export type Provider = {
  name: string;
  // The first model is the default.
  models: Model[];
  stream(
    completion: Completion,
    onText: (text: string) => void,
  ): Promise<Usage>;
};

type Field = keyof Omit<Completion, "model" | "messages">;

const MAX_RETRIES = 3;

// Resolves the model and warns about the fields this provider can't apply.
function prepare(
  name: string,
  models: Model[],
  completion: Completion,
  ignored: Field[],
): string {
  const model = completion.model ?? models[0].id;
  if (!models.some((m) => m.id === model)) {
    throw new Error(`${name} has no model "${model}"`);
  }
  const set = ignored.filter((field) => completion[field] !== undefined);
  if (set.length > 0) {
    console.warn(`${name} ignores ${set.join(", ")}`);
  }
  return model;
}

function requireMaxTokens(name: string, completion: Completion): number {
  if (completion.maxTokens === undefined) {
    throw new Error(`${name} needs maxTokens`);
  }
  return completion.maxTokens;
}

function requireKey(variable: string, key: string | undefined): string {
  if (!key) throw new Error(`${variable} is not set`);
  return key;
}

export type AnthropicOptions = ConstructorParameters<typeof Anthropic>[0];

export function anthropic(options?: AnthropicOptions): Provider {
  const name = "anthropic";
  const models: Model[] = [
    { id: "claude-haiku-5-5", price: { input: 0.1, output: 0.5 } },
    { id: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
    { id: "claude-opus-5-5", price: { input: 4, output: 20 } },
  ];
  let client: Anthropic | undefined;

  return {
    name,
    models,
    async stream(completion, onText) {
      const model = prepare(name, models, completion, ["temperature", "topP"]);
      const maxTokens = requireMaxTokens(name, completion);
      client ??= new Anthropic({
        maxRetries: MAX_RETRIES,
        ...options,
        apiKey:
          options?.apiKey ??
          requireKey("ANTHROPIC_API_KEY", getEnv().ANTHROPIC_API_KEY),
      });

      const events = await client.messages.create({
        model,
        max_tokens: maxTokens,
        system: completion.system,
        messages: completion.messages,
        stop_sequences: completion.stopSequences,
        output_config: completion.effort
          ? { effort: completion.effort }
          : undefined,
        stream: true,
      });

      const usage: Usage = { input_tokens: 0, output_tokens: 0 };
      for await (const event of events) {
        readAnthropicEvent(event, usage, onText);
      }
      return usage;
    },
  };
}

function readAnthropicEvent(
  event: Anthropic.RawMessageStreamEvent,
  usage: Usage,
  onText: (text: string) => void,
) {
  if (event.type === "message_start") {
    Object.assign(usage, anthropicUsage(event.message.usage));
    return;
  }
  if (event.type === "message_delta") {
    Object.assign(usage, anthropicUsage(event.usage));
    return;
  }
  if (
    event.type === "content_block_delta" &&
    event.delta.type === "text_delta"
  ) {
    onText(event.delta.text);
  }
}

type AnthropicUsage = {
  input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  output_tokens?: number | null;
};

// Cache reads and writes are input tokens too.
function anthropicUsage(usage: AnthropicUsage | undefined): Partial<Usage> {
  const result: Partial<Usage> = {};
  if (typeof usage?.input_tokens === "number") {
    result.input_tokens =
      usage.input_tokens +
      (usage.cache_creation_input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0);
  }
  if (typeof usage?.output_tokens === "number") {
    result.output_tokens = usage.output_tokens;
  }
  return result;
}

export type OpenAIOptions = ConstructorParameters<typeof OpenAI>[0];

export function openai(options?: OpenAIOptions): Provider {
  const name = "openai";
  const models: Model[] = [
    { id: "gpt-5.4-mini", price: { input: 0.75, output: 4.5 } },
    { id: "gpt-5.5", price: { input: 5, output: 30 } },
  ];
  let client: OpenAI | undefined;

  return {
    name,
    models,
    async stream(completion, onText) {
      const model = prepare(name, models, completion, ["stopSequences"]);
      const maxTokens = requireMaxTokens(name, completion);
      client ??= new OpenAI({
        maxRetries: MAX_RETRIES,
        ...options,
        apiKey:
          options?.apiKey ??
          requireKey("OPENAI_API_KEY", getEnv().OPENAI_API_KEY),
      });

      const events = await client.responses.create({
        model,
        instructions: completion.system,
        input: completion.messages,
        max_output_tokens: maxTokens,
        reasoning: completion.effort
          ? { effort: completion.effort }
          : undefined,
        temperature: completion.temperature,
        top_p: completion.topP,
        stream: true,
      });

      for await (const event of events) {
        const usage = readOpenAIEvent(event, onText);
        if (usage) return usage;
      }
      throw new Error("openai stream ended without a final event");
    },
  };
}

// Returns the usage once the response ends.
function readOpenAIEvent(
  event: OpenAI.Responses.ResponseStreamEvent,
  onText: (text: string) => void,
): Usage | undefined {
  if (event.type === "response.output_text.delta") {
    onText(event.delta);
    return;
  }
  if (event.type === "response.failed") {
    const message = event.response.error?.message ?? "unknown error";
    throw new Error(`openai failed: ${message}`);
  }
  if (event.type === "error") {
    throw new Error(`openai failed: ${event.message}`);
  }
  if (event.type === "response.incomplete") {
    const reason = event.response.incomplete_details?.reason;
    console.warn(`openai stopped early: ${reason ?? "unknown reason"}`);
  }
  if (
    event.type !== "response.completed" &&
    event.type !== "response.incomplete"
  ) {
    return;
  }
  return {
    input_tokens: event.response.usage?.input_tokens ?? 0,
    output_tokens: event.response.usage?.output_tokens ?? 0,
  };
}

export type ClaudeCliOptions = { command?: string };

export function claudeCli(options?: ClaudeCliOptions): Provider {
  const name = "claude-cli";
  // Billed to the Claude login, not per token.
  const models: Model[] = [{ id: "haiku" }, { id: "sonnet" }, { id: "opus" }];
  const command = options?.command ?? "claude";

  return {
    name,
    models,
    async stream(completion, onText) {
      const model = prepare(name, models, completion, [
        "maxTokens",
        "stopSequences",
        "temperature",
        "topP",
      ]);
      const args = [
        "-p",
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        "--model",
        model,
        // No tools, settings, MCP servers or saved session: the CLI only answers.
        "--tools",
        "",
        "--setting-sources",
        "",
        "--strict-mcp-config",
        "--no-session-persistence",
      ];
      if (completion.system) args.push("--system-prompt", completion.system);
      if (completion.effort) args.push("--effort", completion.effort);

      // No shell, and the prompt goes on stdin, so its text is never parsed as a command.
      const child = spawn(command, args, {
        cwd: tmpdir(),
        env: getClaudeCliEnv(),
        stdio: ["pipe", "pipe", "pipe"],
      });
      const exited = new Promise<number | null>((resolve, reject) => {
        child.on("error", reject);
        child.on("close", resolve);
      });
      // Read once the output ends; until then, a failed spawn must not go unhandled.
      exited.catch(() => {});
      let stderr = "";
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.stdin.on("error", () => {});
      child.stdin.end(cliPrompt(completion.messages));

      let result: CliResult | undefined;
      try {
        for await (const line of createInterface({ input: child.stdout })) {
          result = readCliLine(line, onText) ?? result;
        }
      } finally {
        if (child.exitCode === null) child.kill();
      }

      const code = await exited;
      if (result?.usage && code === 0) return result.usage;
      const reason = result?.error ?? (stderr.trim() || `exit code ${code}`);
      throw new Error(`claude-cli failed: ${reason}`);
    },
  };
}

type CliResult = { usage?: Usage; error?: string };

// Returns the outcome once the CLI prints its result line.
function readCliLine(
  line: string,
  onText: (text: string) => void,
): CliResult | undefined {
  const event = parseLine(line);
  if (isCliTextDelta(event)) {
    onText(event.event.delta.text);
    return;
  }
  if (event?.type !== "result") return;
  if (event.is_error) return { error: String(event.result) };
  const usage: Usage = {
    input_tokens: 0,
    output_tokens: 0,
    ...anthropicUsage(event.usage),
  };
  if (typeof event.total_cost_usd === "number") {
    usage.cost_usd = event.total_cost_usd;
  }
  return { usage };
}

type CliTextDelta = {
  type: "stream_event";
  event: {
    type: "content_block_delta";
    delta: { type: "text_delta"; text: string };
  };
};

function isCliTextDelta(event: unknown): event is CliTextDelta {
  const line = event as Partial<CliTextDelta> | undefined;
  return (
    line?.type === "stream_event" &&
    line.event?.type === "content_block_delta" &&
    line.event.delta?.type === "text_delta"
  );
}

// Lines that aren't JSON, such as a warning banner, carry no events.
function parseLine(line: string) {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

// The CLI takes one prompt, so earlier turns are written out as a transcript.
function cliPrompt(messages: Message[]): string {
  if (messages.length === 1) return messages[0].content;
  return messages
    .map(
      ({ role, content }) =>
        `${role === "user" ? "User" : "Assistant"}: ${content}`,
    )
    .join("\n\n");
}
