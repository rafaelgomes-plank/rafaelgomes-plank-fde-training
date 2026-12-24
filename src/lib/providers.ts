import "server-only";

import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";

import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

import { getClaudeCliEnv, getEnv } from "@/lib/env";
import type { Tool, ToolContext, ToolResult } from "@/lib/tool";

// USD per million tokens, as published by the vendor.
export type Price = {
  input: number;
  output: number;
  // Cache reads and writes; the input price when unset.
  cacheRead?: number;
  cacheWrite?: number;
  // For prompts over LONG_PROMPT input tokens; this price when unset.
  long?: Price;
};

export const LONG_PROMPT = 100_000;

export type Model = { id: string; price?: Price };

// Anthropic's rates, checked on 2026-12-21: a cache write costs 1.25x input.
const ANTHROPIC_MODELS: Model[] = [
  {
    id: "claude-haiku-5-5",
    price: {
      input: 0.1,
      output: 0.5,
      cacheRead: 0.01,
      cacheWrite: 0.125,
      long: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 },
    },
  },
  {
    id: "claude-sonnet-5-5",
    price: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  },
];

// Priced, but not offered as a chat model.
const PRICED_ONLY: Model[] = [
  {
    id: "claude-opus-5-5",
    price: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  },
  // OpenAI's rates, checked on 2026-12-24. Its higher rates over 272,000 input tokens aren't counted.
  {
    id: "gpt-6-luna",
    price: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  },
];

const OPENAI_MODELS: Model[] = [
  { id: "gpt-5.4-mini", price: { input: 0.75, output: 4.5 } },
  { id: "gpt-5.5", price: { input: 5, output: 30 } },
];

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

export type Effort = (typeof EFFORTS)[number];

// An assistant message keeps the tools it called, so later turns see their results.
export type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; calls?: ToolCall[] };

export type Completion = {
  model?: string;
  system?: string;
  messages: Message[];
  maxTokens?: number;
  effort?: Effort;
  stopSequences?: string[];
  temperature?: number;
  topP?: number;
  tools?: Tool[];
};

export type ToolCall = { name: string; input: unknown; result: ToolResult };

export type StreamEvents = {
  text(delta: string): void;
  tool?(call: ToolCall): void;
};

export type Usage = {
  // Includes the cache reads and writes below.
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  // The share of these totals from prompts over LONG_PROMPT input tokens.
  long?: Tokens;
  // What the turn would cost at API prices, when the provider reports it.
  cost_usd?: number;
  // The reply stopped at maxTokens.
  truncated?: boolean;
};

export type Tokens = Pick<
  Usage,
  "input_tokens" | "output_tokens" | "cache_read_tokens" | "cache_write_tokens"
>;

function tokenDollars(rates: Price, tokens: Tokens): number {
  const read = tokens.cache_read_tokens ?? 0;
  const write = tokens.cache_write_tokens ?? 0;
  const uncached = tokens.input_tokens - read - write;
  return (
    (uncached * rates.input +
      read * (rates.cacheRead ?? rates.input) +
      write * (rates.cacheWrite ?? rates.input) +
      tokens.output_tokens * rates.output) /
    1_000_000
  );
}

function minus(tokens: Tokens, part: Tokens): Tokens {
  return {
    input_tokens: tokens.input_tokens - part.input_tokens,
    output_tokens: tokens.output_tokens - part.output_tokens,
    cache_read_tokens:
      (tokens.cache_read_tokens ?? 0) - (part.cache_read_tokens ?? 0),
    cache_write_tokens:
      (tokens.cache_write_tokens ?? 0) - (part.cache_write_tokens ?? 0),
  };
}

// Only usage built with addUsage knows which calls were long prompts.
export function priced(price: Price, usage: Usage): number {
  if (!usage.long) return tokenDollars(price, usage);
  return (
    tokenDollars(price, minus(usage, usage.long)) +
    tokenDollars(price.long ?? price, usage.long)
  );
}

export function priceOf(modelId: string): Price | undefined {
  const models = [...ANTHROPIC_MODELS, ...OPENAI_MODELS, ...PRICED_ONLY];
  return models.find(({ id }) => id === modelId)?.price;
}

// The provider's own estimate when it reports one, else 0 for a model with no published price.
export function costOf(modelId: string, usage: Usage): number {
  if (usage.cost_usd !== undefined) return usage.cost_usd;
  const price = priceOf(modelId);
  return price ? priced(price, usage) : 0;
}

export type Provider = {
  name: string;
  // The small model, which is the default, then the large one.
  models: Model[];
  stream(completion: Completion, events: StreamEvents): Promise<Usage>;
};

type Field = keyof Omit<Completion, "model" | "messages">;

const MAX_RETRIES = 3;
export const MAX_ROUNDS = 8;
// Covers thinking too: a lower limit can leave no room for the answer.
export const DEFAULT_MAX_TOKENS = 4096;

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

function addTokens(total: Tokens, more: Partial<Tokens>) {
  total.input_tokens += more.input_tokens ?? 0;
  total.output_tokens += more.output_tokens ?? 0;
  if (more.cache_read_tokens) {
    total.cache_read_tokens =
      (total.cache_read_tokens ?? 0) + more.cache_read_tokens;
  }
  if (more.cache_write_tokens) {
    total.cache_write_tokens =
      (total.cache_write_tokens ?? 0) + more.cache_write_tokens;
  }
}

function addLong(total: Usage, tokens: Partial<Tokens>) {
  total.long ??= { input_tokens: 0, output_tokens: 0 };
  addTokens(total.long, tokens);
}

// Adds one model call's usage.
export function addUsage(total: Usage, call: Partial<Usage>) {
  addTokens(total, call);
  if ((call.input_tokens ?? 0) > LONG_PROMPT) addLong(total, call);
}

// Adds usage that addUsage summed, such as another agent's.
export function addTotals(total: Usage, more: Usage) {
  addTokens(total, more);
  if (more.long) addLong(total, more.long);
}

function warnRoundLimit(name: string) {
  console.warn(`${name} stopped after ${MAX_ROUNDS} tool rounds`);
}

// Failures go back to the model as results, so it sees what went wrong.
export async function runTool(
  tools: Tool[],
  name: string,
  input: unknown,
  context?: ToolContext,
): Promise<ToolResult> {
  const tool = tools.find((t) => t.name === name);
  if (!tool) return { ok: false, error: `Unknown tool "${name}"` };
  const parsed = tool.input.safeParse(dropNulls(input));
  if (!parsed.success) {
    return { ok: false, error: `Invalid input: ${parsed.error.message}` };
  }
  try {
    return await tool.run(parsed.data, context);
  } catch (error) {
    return { ok: false, error: `${name} failed: ${(error as Error).message}` };
  }
}

// Strict OpenAI schemas send optional fields as null.
function dropNulls(input: unknown): unknown {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return input;
  }
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== null),
  );
}

function resultText(result: ToolResult): string {
  return result.ok ? result.output : result.error;
}

// Each round's text starts a new paragraph, so rounds don't run together.
function paragraphs(events: StreamEvents) {
  let wrote = false;
  let pending = false;
  return {
    text(delta: string) {
      if (!delta) return;
      if (pending) events.text("\n\n");
      pending = false;
      wrote = true;
      events.text(delta);
    },
    nextRound() {
      pending = wrote;
    },
  };
}

export type AnthropicOptions = ConstructorParameters<typeof Anthropic>[0];

export function anthropic(options?: AnthropicOptions): Provider {
  const name = "anthropic";
  const models = ANTHROPIC_MODELS;
  let client: Anthropic | undefined;

  return {
    name,
    models,
    async stream(completion, events) {
      const model = prepare(name, models, completion, ["temperature", "topP"]);
      const maxTokens = requireMaxTokens(name, completion);
      client ??= new Anthropic({
        maxRetries: MAX_RETRIES,
        ...options,
        apiKey:
          options?.apiKey ??
          requireKey("ANTHROPIC_API_KEY", getEnv().ANTHROPIC_API_KEY),
      });
      const tools = completion.tools ?? [];
      const definitions =
        tools.length > 0 ? tools.map(anthropicTool) : undefined;
      const messages = anthropicMessages(completion.messages);
      const usage: Usage = { input_tokens: 0, output_tokens: 0 };
      const text = paragraphs(events);

      for (let round = 1; ; round++) {
        const stream = client.messages.stream({
          model,
          max_tokens: maxTokens,
          system: completion.system,
          messages,
          stop_sequences: completion.stopSequences,
          output_config: completion.effort
            ? { effort: completion.effort }
            : undefined,
          tools: definitions,
        });
        stream.on("text", (delta) => text.text(delta));
        const message = await stream.finalMessage();
        addUsage(usage, anthropicUsage(message.usage));
        if (message.stop_reason === "max_tokens") usage.truncated = true;
        // Any other stop, max_tokens inside a tool_use included, ends the turn.
        if (message.stop_reason !== "tool_use") return usage;
        const uses = message.content.filter((b) => b.type === "tool_use");
        if (uses.length === 0) return usage;
        if (round === MAX_ROUNDS) {
          warnRoundLimit(name);
          return usage;
        }

        const results = await Promise.all(
          uses.map(async (block): Promise<Anthropic.ToolResultBlockParam> => {
            const result = await runTool(tools, block.name, block.input);
            events.tool?.({ name: block.name, input: block.input, result });
            return {
              type: "tool_result",
              tool_use_id: block.id,
              content: resultText(result),
              is_error: !result.ok,
            };
          }),
        );
        messages.push(
          { role: "assistant", content: message.content },
          { role: "user", content: results },
        );
        text.nextRound();
      }
    },
  };
}

// Earlier calls replay as tool_use and tool_result blocks, before the reply text.
function anthropicMessages(messages: Message[]): Anthropic.MessageParam[] {
  return messages.flatMap((message, i): Anthropic.MessageParam[] => {
    if (message.role === "user" || !message.calls?.length) {
      return [{ role: message.role, content: message.content }];
    }
    const id = (j: number) => `history_${i}_${j}`;
    const replay: Anthropic.MessageParam[] = [
      {
        role: "assistant",
        content: message.calls.map((call, j) => ({
          type: "tool_use" as const,
          id: id(j),
          name: call.name,
          input: toolInput(call.input),
        })),
      },
      {
        role: "user",
        content: message.calls.map((call, j) => ({
          type: "tool_result" as const,
          tool_use_id: id(j),
          content: resultText(call.result),
          is_error: !call.result.ok,
        })),
      },
    ];
    if (message.content) {
      replay.push({ role: "assistant", content: message.content });
    }
    return replay;
  });
}

// Input that didn't parse as an object replays as an empty one.
function toolInput(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return {};
  }
  return input as Record<string, unknown>;
}

function anthropicTool(tool: Tool): Anthropic.Tool {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema as Anthropic.Tool.InputSchema,
    eager_input_streaming: true,
  };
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
    const read = usage.cache_read_input_tokens ?? 0;
    const write = usage.cache_creation_input_tokens ?? 0;
    result.input_tokens = usage.input_tokens + read + write;
    if (read) result.cache_read_tokens = read;
    if (write) result.cache_write_tokens = write;
  }
  if (typeof usage?.output_tokens === "number") {
    result.output_tokens = usage.output_tokens;
  }
  return result;
}

export type OpenAIOptions = ConstructorParameters<typeof OpenAI>[0];

export function openai(options?: OpenAIOptions): Provider {
  const name = "openai";
  const models = OPENAI_MODELS;
  let client: OpenAI | undefined;

  return {
    name,
    models,
    async stream(completion, events) {
      const model = prepare(name, models, completion, ["stopSequences"]);
      const maxTokens = requireMaxTokens(name, completion);
      const openaiClient = (client ??= new OpenAI({
        maxRetries: MAX_RETRIES,
        ...options,
        apiKey:
          options?.apiKey ??
          requireKey("OPENAI_API_KEY", getEnv().OPENAI_API_KEY),
      }));
      const tools = completion.tools ?? [];
      const definitions = tools.length > 0 ? tools.map(openaiTool) : undefined;
      const input = openaiInput(completion.messages);
      const usage: Usage = { input_tokens: 0, output_tokens: 0 };
      const text = paragraphs(events);

      for (let round = 1; ; round++) {
        const stream = await openaiClient.responses.create({
          model,
          instructions: completion.system,
          input,
          max_output_tokens: maxTokens,
          reasoning: completion.effort
            ? { effort: completion.effort }
            : undefined,
          temperature: completion.temperature,
          top_p: completion.topP,
          tools: definitions,
          stream: true,
          // Nothing is stored, so each round sends the reasoning back itself.
          store: false,
          include: ["reasoning.encrypted_content"],
        });
        const response = await readOpenAIStream(stream, text.text);
        addUsage(usage, {
          input_tokens: response.usage?.input_tokens,
          output_tokens: response.usage?.output_tokens,
        });
        if (response.incomplete_details?.reason === "max_output_tokens") {
          usage.truncated = true;
        }
        // An incomplete response may hold a cut-off call, so it ends the turn.
        const calls =
          response.status === "completed"
            ? response.output.filter((item) => item.type === "function_call")
            : [];
        if (calls.length === 0) return usage;
        if (round === MAX_ROUNDS) {
          warnRoundLimit(name);
          return usage;
        }

        // Our requests only produce messages, reasoning and function calls, all valid input.
        input.push(...(response.output as OpenAI.Responses.ResponseInput));
        const outputs = await Promise.all(
          calls.map(async (call) => {
            const args = parseJson(call.arguments);
            const result = await runTool(tools, call.name, args);
            events.tool?.({ name: call.name, input: args, result });
            return {
              type: "function_call_output" as const,
              call_id: call.call_id,
              output: resultText(result),
            };
          }),
        );
        input.push(...outputs);
        text.nextRound();
      }
    },
  };
}

// Earlier calls replay as function_call and function_call_output items, before the reply text.
function openaiInput(messages: Message[]): OpenAI.Responses.ResponseInput {
  return messages.flatMap((message, i): OpenAI.Responses.ResponseInput => {
    if (message.role === "user" || !message.calls?.length) {
      return [{ role: message.role, content: message.content }];
    }
    const replay: OpenAI.Responses.ResponseInput = message.calls.flatMap(
      (call, j) => [
        {
          type: "function_call" as const,
          call_id: `history_${i}_${j}`,
          name: call.name,
          arguments: JSON.stringify(toolInput(call.input)),
        },
        {
          type: "function_call_output" as const,
          call_id: `history_${i}_${j}`,
          output: resultText(call.result),
        },
      ],
    );
    if (message.content) {
      replay.push({ role: "assistant", content: message.content });
    }
    return replay;
  });
}

function openaiTool(tool: Tool): OpenAI.Responses.FunctionTool {
  return {
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: strictSchema(tool.inputSchema),
    strict: true,
  };
}

// Keywords strict mode rejects; runTool still checks them.
const UNSTRICT_KEYWORDS = ["default", "minLength", "maxLength"];

// Strict mode needs closed objects with every field required, so optional fields become nullable.
export function strictSchema(
  schema: Record<string, unknown>,
): Record<string, unknown> {
  const kept = Object.fromEntries(
    Object.entries(schema).filter(([key]) => !UNSTRICT_KEYWORDS.includes(key)),
  );
  if (schema.type !== "object") return kept;
  const properties = (schema.properties ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  const required = new Set((schema.required ?? []) as string[]);
  return {
    ...kept,
    properties: Object.fromEntries(
      Object.entries(properties).map(([key, property]) => {
        const strict = strictSchema(property);
        if (required.has(key)) return [key, strict];
        return [key, { anyOf: [strict, { type: "null" }] }];
      }),
    ),
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

async function readOpenAIStream(
  stream: AsyncIterable<OpenAI.Responses.ResponseStreamEvent>,
  onText: (text: string) => void,
): Promise<OpenAI.Responses.Response> {
  for await (const event of stream) {
    const response = readOpenAIEvent(event, onText);
    if (response) return response;
  }
  throw new Error("openai stream ended without a final event");
}

// Returns the response once it ends.
function readOpenAIEvent(
  event: OpenAI.Responses.ResponseStreamEvent,
  onText: (text: string) => void,
): OpenAI.Responses.Response | undefined {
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
  return event.response;
}

export type ClaudeCliOptions = {
  command?: string;
  // Stops the command while it answers.
  signal?: AbortSignal;
  // A JSON schema: the only text is then one JSON value that fits it.
  schema?: object;
};

export function claudeCli(options?: ClaudeCliOptions): Provider {
  const name = "claude-cli";
  // Billed to the Claude login, not per token.
  const models: Model[] = [{ id: "haiku" }, { id: "sonnet" }];
  const command = options?.command ?? "claude";
  const schema = options?.schema;

  return {
    name,
    models,
    async stream(completion, events) {
      const model = prepare(name, models, completion, [
        "maxTokens",
        "stopSequences",
        "temperature",
        "topP",
        "tools",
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
      if (schema) args.push("--json-schema", JSON.stringify(schema));

      // No shell, and the prompt goes on stdin, so its text is never parsed as a command.
      const child = spawn(/*turbopackIgnore: true*/ command, args, {
        cwd: tmpdir(),
        env: getClaudeCliEnv(),
        signal: options?.signal,
        stdio: ["pipe", "pipe", "pipe"],
      });
      const exited = new Promise<number | null>((resolve, reject) => {
        child.on("error", reject);
        child.on("close", resolve);
      });
      // Read once the output ends; until then, a failed spawn must not go unhandled.
      exited.catch(() => {});
      let stderr = "";
      // Only the end is kept: it goes into the error, and the CLI can print a lot.
      child.stderr.on(
        "data",
        (chunk) => (stderr = (stderr + chunk).slice(-4096)),
      );
      child.stdin.on("error", () => {});
      child.stdin.end(cliPrompt(completion.messages));

      // With a schema, any other text is the model thinking out loud.
      const onText = schema ? () => {} : (text: string) => events.text(text);
      let result: CliResult | undefined;
      try {
        for await (const line of createInterface({ input: child.stdout })) {
          result = readCliLine(line, onText) ?? result;
        }
      } finally {
        if (child.exitCode === null) child.kill();
      }

      const code = await exited;
      if (result?.usage && code === 0) {
        if (!schema) return result.usage;
        if (result.output === undefined) {
          throw new Error("claude-cli failed: no structured output");
        }
        events.text(JSON.stringify(result.output));
        return result.usage;
      }
      const reason = result?.error ?? (stderr.trim() || `exit code ${code}`);
      throw new Error(`claude-cli failed: ${reason}`);
    },
  };
}

type CliResult = { usage?: Usage; output?: unknown; error?: string };

// Returns the outcome once the CLI prints its result line.
function readCliLine(
  line: string,
  onText: (text: string) => void,
): CliResult | undefined {
  const event = parseJson(line);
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
  return { usage, output: event.structured_output };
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

// Text that isn't JSON, such as a CLI warning banner, parses to undefined.
function parseJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// The CLI takes one prompt, so earlier turns are written out as a transcript.
// Every "<" is escaped, so a message can't close its tag and fake a turn.
function cliPrompt(messages: Message[]): string {
  if (messages.length === 1) return messages[0].content;
  return messages
    .map(
      ({ role, content }) =>
        `<${role}>${content.replaceAll("<", "&lt;")}</${role}>`,
    )
    .join("\n\n");
}
