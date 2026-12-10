import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  anthropic,
  claudeCli,
  type Completion,
  openai,
  type Provider,
  runTool,
  strictSchema,
  type ToolCall,
} from "@/lib/providers";
import { calculatorTool, getTools, tool } from "@/lib/tools";

type DeepPartial<T> = T extends object
  ? { [K in keyof T]?: DeepPartial<T[K]> }
  : T;

const completion: Completion = {
  system: "Be brief.",
  messages: [{ role: "user", content: "Say hello." }],
  maxTokens: 1000,
  effort: "low",
  stopSequences: ["END"],
};

const anthropicEvents: DeepPartial<Anthropic.RawMessageStreamEvent>[] = [
  {
    type: "message_start",
    message: {
      type: "message",
      role: "assistant",
      content: [],
      usage: {
        input_tokens: 10,
        cache_creation_input_tokens: 5,
        cache_read_input_tokens: 2,
        output_tokens: 1,
      },
    },
  },
  {
    type: "content_block_start",
    index: 0,
    content_block: { type: "text", text: "" },
  },
  {
    type: "content_block_delta",
    index: 0,
    delta: { type: "text_delta", text: "Hel" },
  },
  {
    type: "content_block_delta",
    index: 0,
    delta: { type: "text_delta", text: "lo" },
  },
  { type: "content_block_stop", index: 0 },
  {
    type: "message_delta",
    delta: { stop_reason: "end_turn" },
    usage: {
      input_tokens: 10,
      cache_creation_input_tokens: 5,
      cache_read_input_tokens: 2,
      output_tokens: 7,
    },
  },
  { type: "message_stop" },
];

const openaiEvents: DeepPartial<OpenAI.Responses.ResponseStreamEvent>[] = [
  {
    type: "response.created",
    sequence_number: 0,
    response: { status: "in_progress" },
  },
  { type: "response.output_text.delta", sequence_number: 1, delta: "Hel" },
  { type: "response.output_text.delta", sequence_number: 2, delta: "lo" },
  {
    type: "response.completed",
    sequence_number: 3,
    response: {
      status: "completed",
      output: [],
      usage: { input_tokens: 17, output_tokens: 7, total_tokens: 24 },
    },
  },
];

function eventStream<T extends { type?: unknown }>(events: T[]): Response {
  const body = events
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function failure(status: number): Response {
  return new Response(JSON.stringify({ error: { message: "busy" } }), {
    status,
    headers: { "content-type": "application/json", "retry-after-ms": "0" },
  });
}

const fetchMock = vi.fn<typeof fetch>();

function sentBody(call = 0) {
  return JSON.parse(fetchMock.mock.calls[call][1]?.body as string);
}

const fakeAnthropic = () => anthropic({ apiKey: "test", fetch: fetchMock });
const fakeOpenAI = () => openai({ apiKey: "test", fetch: fetchMock });

// A stand-in for `claude` that records its arguments, stdin and environment, then replays fakeClaudeScript.
const dir = mkdtempSync(join(tmpdir(), "fake-claude-"));
const fakeClaude = join(dir, "claude");
const fakeClaudeLog = join(dir, "log.json");
const fakeClaudeScript = join(dir, "script.json");
writeFileSync(
  fakeClaude,
  `#!/usr/bin/env node
const fs = require("node:fs");
const stdin = fs.readFileSync(0, "utf8");
fs.writeFileSync(${JSON.stringify(fakeClaudeLog)}, JSON.stringify({ args: process.argv.slice(2), stdin, env: Object.keys(process.env) }));
const script = JSON.parse(fs.readFileSync(${JSON.stringify(fakeClaudeScript)}, "utf8"));
for (const line of script.output) console.log(typeof line === "string" ? line : JSON.stringify(line));
process.stderr.write(script.stderr);
process.exit(script.exit);
`,
);
chmodSync(fakeClaude, 0o755);

const cliUsage = {
  input_tokens: 10,
  cache_creation_input_tokens: 5,
  cache_read_input_tokens: 2,
  output_tokens: 7,
};
const cliOutput = [
  { type: "system", subtype: "init" },
  ...anthropicEvents.map((event) => ({ type: "stream_event", event })),
  {
    type: "result",
    subtype: "success",
    is_error: false,
    result: "Hello",
    usage: cliUsage,
    total_cost_usd: 0.0042,
  },
];

function fakeCli(output: unknown[] = cliOutput, exit = 0, stderr = "") {
  writeFileSync(fakeClaudeScript, JSON.stringify({ output, exit, stderr }));
  return claudeCli({ command: fakeClaude });
}

function cliCall(): { args: string[]; stdin: string; env: string[] } {
  return JSON.parse(readFileSync(fakeClaudeLog, "utf8"));
}

async function collect(provider: Provider, input: Completion = completion) {
  const texts: string[] = [];
  const calls: ToolCall[] = [];
  const usage = await provider.stream(input, {
    text: (text) => texts.push(text),
    tool: (call) => calls.push(call),
  });
  return { texts, usage, calls };
}

const warn = vi.spyOn(console, "warn");

beforeEach(() => {
  fetchMock.mockReset();
  warn.mockReset().mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("streaming", () => {
  it("anthropic passes text deltas in order and counts cached input", async () => {
    fetchMock.mockResolvedValue(eventStream(anthropicEvents));

    expect(await collect(fakeAnthropic())).toEqual({
      texts: ["Hel", "lo"],
      usage: { input_tokens: 17, output_tokens: 7 },
      calls: [],
    });
  });

  it("openai passes text deltas in order and takes usage from the final event", async () => {
    fetchMock.mockResolvedValue(eventStream(openaiEvents));

    expect(await collect(fakeOpenAI())).toEqual({
      texts: ["Hel", "lo"],
      usage: { input_tokens: 17, output_tokens: 7 },
      calls: [],
    });
  });

  it("claude-cli passes text deltas in order and takes usage and cost from the result", async () => {
    expect(await collect(fakeCli())).toEqual({
      texts: ["Hel", "lo"],
      usage: { input_tokens: 17, output_tokens: 7, cost_usd: 0.0042 },
      calls: [],
    });
  });
});

describe("requests", () => {
  const withTemperature = { ...completion, temperature: 0.2 };

  it("anthropic sends the default model and the fields it supports", async () => {
    fetchMock.mockResolvedValue(eventStream(anthropicEvents));

    await collect(fakeAnthropic(), withTemperature);

    expect(sentBody()).toEqual({
      model: "claude-haiku-5-5",
      max_tokens: 1000,
      system: "Be brief.",
      messages: [{ role: "user", content: "Say hello." }],
      stop_sequences: ["END"],
      output_config: { effort: "low" },
      stream: true,
    });
    expect(warn).toHaveBeenCalledWith("anthropic ignores temperature");
  });

  it("openai sends the default model and the fields it supports", async () => {
    fetchMock.mockResolvedValue(eventStream(openaiEvents));

    await collect(fakeOpenAI(), withTemperature);

    expect(sentBody()).toEqual({
      model: "gpt-5.4-mini",
      instructions: "Be brief.",
      input: [{ role: "user", content: "Say hello." }],
      max_output_tokens: 1000,
      reasoning: { effort: "low" },
      temperature: 0.2,
      stream: true,
    });
    expect(warn).toHaveBeenCalledWith("openai ignores stopSequences");
  });

  it("claude-cli runs without tools or settings and sends the prompt on stdin", async () => {
    await collect(fakeCli(), withTemperature);

    const { args, stdin } = cliCall();
    expect(args).toEqual(
      expect.arrayContaining([
        "--model",
        "haiku",
        "--system-prompt",
        "Be brief.",
        "--effort",
        "low",
      ]),
    );
    expect(args.join(" ")).toContain(
      "--tools  --setting-sources  --strict-mcp-config",
    );
    expect(stdin).toBe("Say hello.");
    expect(warn).toHaveBeenCalledWith(
      "claude-cli ignores maxTokens, stopSequences, temperature",
    );
  });

  it("claude-cli writes earlier turns as a transcript", async () => {
    await collect(fakeCli(), {
      messages: [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello" },
        { role: "user", content: "Bye" },
      ],
    });

    expect(cliCall().stdin).toBe("User: Hi\n\nAssistant: Hello\n\nUser: Bye");
    expect(warn).not.toHaveBeenCalled();
  });

  it("uses the model the completion names", async () => {
    fetchMock.mockResolvedValue(eventStream(anthropicEvents));

    await collect(fakeAnthropic(), { ...completion, model: "claude-opus-5-5" });

    expect(sentBody().model).toBe("claude-opus-5-5");
  });
});

describe.each([
  ["anthropic", fakeAnthropic, eventStream(anthropicEvents)],
  ["openai", fakeOpenAI, eventStream(openaiEvents)],
] as const)("%s retries", (_, provider, stream) => {
  it("recovers from a rate limit and a server error", async () => {
    fetchMock
      .mockResolvedValueOnce(failure(429))
      .mockResolvedValueOnce(failure(500))
      .mockResolvedValueOnce(stream);

    expect((await collect(provider())).texts).toEqual(["Hel", "lo"]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rejects after 3 failed retries", async () => {
    fetchMock.mockImplementation(async () => failure(429));

    await expect(collect(provider())).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe("failures", () => {
  it.each([
    ["anthropic", anthropic, "ANTHROPIC_API_KEY"],
    ["openai", openai, "OPENAI_API_KEY"],
  ] as const)(
    "%s rejects without an API key, but is created",
    async (_, factory, variable) => {
      vi.stubEnv(variable, "");

      const provider = factory({ fetch: fetchMock });

      await expect(collect(provider)).rejects.toThrow(`${variable} is not set`);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["anthropic", fakeAnthropic],
    ["openai", fakeOpenAI],
  ] as const)("%s rejects without maxTokens", async (name, provider) => {
    await expect(
      collect(provider(), { ...completion, maxTokens: undefined }),
    ).rejects.toThrow(`${name} needs maxTokens`);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("claude-cli doesn't need maxTokens", async () => {
    await collect(fakeCli(), { ...completion, maxTokens: undefined });

    expect(warn).toHaveBeenCalledWith("claude-cli ignores stopSequences");
  });

  it.each([
    ["anthropic", fakeAnthropic],
    ["openai", fakeOpenAI],
    ["claude-cli", () => fakeCli()],
  ] as const)("%s rejects a model not in its list", async (name, provider) => {
    await expect(
      collect(provider(), { ...completion, model: "gpt-2" }),
    ).rejects.toThrow(`${name} has no model "gpt-2"`);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("claude-cli rejects with the error it reports", async () => {
    const provider = fakeCli(
      [{ type: "result", is_error: true, result: "Not logged in" }],
      1,
    );

    await expect(collect(provider)).rejects.toThrow(
      "claude-cli failed: Not logged in",
    );
  });

  it("claude-cli rejects with stderr when it exits with an error", async () => {
    const provider = fakeCli([], 2, "boom");

    await expect(collect(provider)).rejects.toThrow("claude-cli failed: boom");
  });

  it("claude-cli rejects when the command doesn't exist", async () => {
    const provider = claudeCli({ command: join(dir, "missing") });

    await expect(collect(provider)).rejects.toThrow();
  });

  it("openai rejects when the response fails", async () => {
    fetchMock.mockResolvedValue(
      eventStream([
        {
          type: "response.failed",
          sequence_number: 0,
          response: {
            status: "failed",
            error: { code: "server_error", message: "overloaded" },
          },
        } satisfies DeepPartial<OpenAI.Responses.ResponseStreamEvent>,
      ]),
    );

    await expect(collect(fakeOpenAI())).rejects.toThrow(
      "openai failed: overloaded",
    );
  });
});

describe("review fixes", () => {
  it("claude-cli doesn't pass server secrets to the CLI", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://secret");
    vi.stubEnv("OPENAI_API_KEY", "sk-secret");
    vi.stubEnv("HOME", "/home/test");

    await collect(fakeCli());

    const { env } = cliCall();
    expect(env).toContain("HOME");
    expect(env).not.toContain("DATABASE_URL");
    expect(env).not.toContain("OPENAI_API_KEY");
  });

  it("claude-cli skips lines that aren't JSON", async () => {
    const provider = fakeCli(["Warning: update available", ...cliOutput]);

    expect((await collect(provider)).texts).toEqual(["Hel", "lo"]);
  });

  it("claude-cli counts missing usage as zero", async () => {
    const provider = fakeCli([
      {
        type: "result",
        is_error: false,
        result: "Hi",
        usage: { output_tokens: 3 },
      },
    ]);

    expect((await collect(provider)).usage).toEqual({
      input_tokens: 0,
      output_tokens: 3,
    });
  });

  it("claude-cli resolves with zero usage when the result has none", async () => {
    const provider = fakeCli([
      { type: "result", is_error: false, result: "Hi" },
    ]);

    expect((await collect(provider)).usage).toEqual({
      input_tokens: 0,
      output_tokens: 0,
    });
  });

  it("openai warns when the response stops early", async () => {
    fetchMock.mockResolvedValue(
      eventStream([
        {
          type: "response.output_text.delta",
          sequence_number: 0,
          delta: "Hel",
        },
        {
          type: "response.incomplete",
          sequence_number: 1,
          response: {
            status: "incomplete",
            incomplete_details: { reason: "max_output_tokens" },
            usage: { input_tokens: 4, output_tokens: 1000 },
          },
        },
      ] satisfies DeepPartial<OpenAI.Responses.ResponseStreamEvent>[]),
    );

    expect((await collect(fakeOpenAI())).usage).toEqual({
      input_tokens: 4,
      output_tokens: 1000,
    });
    expect(warn).toHaveBeenCalledWith(
      "openai stopped early: max_output_tokens",
    );
  });
});

type Block = { text: string } | { id: string; name: string; json: string[] };

// One recorded Anthropic reply: text and tool_use blocks, streamed in pieces.
function anthropicReply(stop: string, blocks: Block[]) {
  const events: DeepPartial<Anthropic.RawMessageStreamEvent>[] = [
    {
      type: "message_start",
      message: {
        type: "message",
        role: "assistant",
        content: [],
        usage: { input_tokens: 10, output_tokens: 1 },
      },
    },
  ];
  blocks.forEach((block, index) => {
    if ("text" in block) {
      events.push(
        {
          type: "content_block_start",
          index,
          content_block: { type: "text", text: "" },
        },
        {
          type: "content_block_delta",
          index,
          delta: { type: "text_delta", text: block.text },
        },
      );
    }
    if ("id" in block) {
      events.push({
        type: "content_block_start",
        index,
        content_block: {
          type: "tool_use",
          id: block.id,
          name: block.name,
          input: {},
        },
      });
      for (const partial_json of block.json) {
        events.push({
          type: "content_block_delta",
          index,
          delta: { type: "input_json_delta", partial_json },
        });
      }
    }
    events.push({ type: "content_block_stop", index });
  });
  events.push(
    {
      type: "message_delta",
      delta: { stop_reason: stop as "end_turn" },
      usage: { output_tokens: 5 },
    },
    { type: "message_stop" },
  );
  return eventStream(events);
}

function openaiReply(
  output: DeepPartial<OpenAI.Responses.ResponseOutputItem>[],
  text: string[] = [],
  status = "completed",
) {
  return eventStream([
    ...text.map((delta, i) => ({
      type: "response.output_text.delta" as const,
      sequence_number: i,
      delta,
    })),
    {
      type:
        status === "completed" ? "response.completed" : "response.incomplete",
      sequence_number: text.length,
      response: {
        status,
        output,
        usage: { input_tokens: 10, output_tokens: 5 },
      },
    },
  ] as DeepPartial<OpenAI.Responses.ResponseStreamEvent>[]);
}

const multiply = {
  id: "toolu_1",
  name: "calculator",
  json: ['{"expression": ', '"6 * 7"}'],
};
const withCalculator: Completion = { ...completion, tools: [calculatorTool] };
const fortyTwo: ToolCall = {
  name: "calculator",
  input: { expression: "6 * 7" },
  result: { ok: true, output: "42" },
};

const throwing = tool({
  name: "boom",
  description: "Always throws.",
  input: z.object({}),
  run: async () => {
    throw new Error("db down");
  },
});

const echo = tool({
  name: "echo",
  description: "Returns its input.",
  input: z.object({ query: z.string(), count: z.number().int().default(5) }),
  run: async (input) => ({ ok: true, output: JSON.stringify(input) }),
});

describe("tools", () => {
  it("anthropic runs a tool and sends back its tool_result", async () => {
    fetchMock
      .mockResolvedValueOnce(
        anthropicReply("tool_use", [{ text: "Let me check." }, multiply]),
      )
      .mockResolvedValueOnce(
        anthropicReply("end_turn", [{ text: "It's 42." }]),
      );

    const { texts, calls, usage } = await collect(
      fakeAnthropic(),
      withCalculator,
    );

    expect(texts).toEqual(["Let me check.", "\n\n", "It's 42."]);
    expect(calls).toEqual([fortyTwo]);
    expect(usage).toEqual({ input_tokens: 20, output_tokens: 10 });
    expect(sentBody(0).tools).toEqual([
      {
        name: "calculator",
        description: calculatorTool.description,
        input_schema: calculatorTool.inputSchema,
        eager_input_streaming: true,
      },
    ]);
    const messages = sentBody(1).messages;
    expect(messages[1]).toMatchObject({
      role: "assistant",
      content: [
        { type: "text", text: "Let me check." },
        {
          type: "tool_use",
          id: "toolu_1",
          name: "calculator",
          input: { expression: "6 * 7" },
        },
      ],
    });
    expect(messages[2]).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_1",
          content: "42",
          is_error: false,
        },
      ],
    });
  });

  it("anthropic sends several results back together, in order", async () => {
    fetchMock
      .mockResolvedValueOnce(
        anthropicReply("tool_use", [
          {
            id: "toolu_1",
            name: "calculator",
            json: ['{"expression": "1 + 1"}'],
          },
          {
            id: "toolu_2",
            name: "calculator",
            json: ['{"expression": "2 + 2"}'],
          },
        ]),
      )
      .mockResolvedValueOnce(
        anthropicReply("end_turn", [{ text: "2 and 4." }]),
      );

    await collect(fakeAnthropic(), withCalculator);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentBody(1).messages[2]).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_1",
          content: "2",
          is_error: false,
        },
        {
          type: "tool_result",
          tool_use_id: "toolu_2",
          content: "4",
          is_error: false,
        },
      ],
    });
  });

  it("anthropic runs nothing when max_tokens cuts a tool_use block", async () => {
    const run = vi.fn();
    const spy = tool({ ...calculatorTool, run });
    fetchMock.mockResolvedValueOnce(
      anthropicReply("max_tokens", [
        { id: "toolu_1", name: "calculator", json: ['{"expression": "6 *'] },
      ]),
    );

    const { calls } = await collect(fakeAnthropic(), {
      ...completion,
      tools: [spy],
    });

    expect(run).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("anthropic starts a round's calls together", async () => {
    let started = 0;
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    // Sequential calls would wait on the gate forever.
    const slow = tool({
      name: "slow",
      description: "Waits for the other call.",
      input: z.object({}),
      run: async () => {
        started++;
        if (started === 2) release();
        await gate;
        return { ok: true, output: "done" };
      },
    });
    fetchMock
      .mockResolvedValueOnce(
        anthropicReply("tool_use", [
          { id: "toolu_1", name: "slow", json: ["{}"] },
          { id: "toolu_2", name: "slow", json: ["{}"] },
        ]),
      )
      .mockResolvedValueOnce(anthropicReply("end_turn", [{ text: "Done." }]));

    await collect(fakeAnthropic(), { ...completion, tools: [slow] });

    expect(started).toBe(2);
  });

  it("anthropic ends the turn when a tool_use stop holds no tool_use block", async () => {
    fetchMock.mockResolvedValueOnce(
      anthropicReply("tool_use", [{ text: "Hmm." }]),
    );

    expect((await collect(fakeAnthropic(), withCalculator)).texts).toEqual([
      "Hmm.",
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("anthropic sends an unknown tool back as an error result", async () => {
    fetchMock
      .mockResolvedValueOnce(
        anthropicReply("tool_use", [
          { id: "toolu_1", name: "nope", json: ["{}"] },
        ]),
      )
      .mockResolvedValueOnce(anthropicReply("end_turn", [{ text: "Sorry." }]));

    await collect(fakeAnthropic(), withCalculator);

    expect(sentBody(1).messages[2].content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_1",
        content: 'Unknown tool "nope"',
        is_error: true,
      },
    ]);
  });

  it("anthropic stops after 8 rounds without running the last calls", async () => {
    const run = vi.fn(async () => ({ ok: true as const, output: "42" }));
    const spy = tool({ ...calculatorTool, run });
    fetchMock.mockImplementation(async () =>
      anthropicReply("tool_use", [multiply]),
    );

    await collect(fakeAnthropic(), { ...completion, tools: [spy] });

    expect(fetchMock).toHaveBeenCalledTimes(8);
    expect(run).toHaveBeenCalledTimes(7);
    expect(warn).toHaveBeenCalledWith("anthropic stopped after 8 tool rounds");
  });

  it("openai runs a tool and sends back its function_call_output", async () => {
    const call = {
      type: "function_call",
      id: "fc_1",
      call_id: "call_1",
      name: "calculator",
      arguments: '{"expression":"6 * 7"}',
      status: "completed",
    } as const;
    fetchMock
      .mockResolvedValueOnce(openaiReply([call]))
      .mockResolvedValueOnce(openaiReply([], ["It's 42."]));

    const { texts, calls, usage } = await collect(fakeOpenAI(), withCalculator);

    expect(texts).toEqual(["It's 42."]);
    expect(calls).toEqual([fortyTwo]);
    expect(usage).toEqual({ input_tokens: 20, output_tokens: 10 });
    expect(sentBody(0).tools).toEqual([
      {
        type: "function",
        name: "calculator",
        description: calculatorTool.description,
        parameters: strictSchema(calculatorTool.inputSchema),
        strict: true,
      },
    ]);
    expect(sentBody(0).tools[0].parameters.additionalProperties).toBe(false);
    expect(sentBody(1).input).toEqual([
      { role: "user", content: "Say hello." },
      call,
      { type: "function_call_output", call_id: "call_1", output: "42" },
    ]);
  });

  it("openai runs nothing when the response is incomplete", async () => {
    const run = vi.fn();
    const spy = tool({ ...calculatorTool, run });
    fetchMock.mockResolvedValueOnce(
      openaiReply(
        [
          {
            type: "function_call",
            call_id: "call_1",
            name: "calculator",
            arguments: '{"expr',
          },
        ],
        [],
        "incomplete",
      ),
    );

    await collect(fakeOpenAI(), { ...completion, tools: [spy] });

    expect(run).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("claude-cli ignores tools", async () => {
    await collect(fakeCli(), {
      messages: completion.messages,
      tools: [calculatorTool],
    });

    expect(warn).toHaveBeenCalledWith("claude-cli ignores tools");
  });
});

describe("runTool", () => {
  it("runs a tool with parsed input", async () => {
    expect(
      await runTool([calculatorTool], "calculator", { expression: "2 + 3" }),
    ).toEqual({
      ok: true,
      output: "5",
    });
  });

  it("returns an error for an unknown tool", async () => {
    expect(await runTool([calculatorTool], "nope", {})).toEqual({
      ok: false,
      error: 'Unknown tool "nope"',
    });
  });

  it("returns an error for invalid input", async () => {
    const result = await runTool([calculatorTool], "calculator", {
      expression: 3,
    });

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      error: expect.stringContaining("Invalid input"),
    });
  });

  it("returns an error when the tool throws", async () => {
    expect(await runTool([throwing], "boom", {})).toEqual({
      ok: false,
      error: "boom failed: db down",
    });
  });

  it("treats a null field as missing, so its default applies", async () => {
    expect(
      await runTool([echo], "echo", { query: "eur usd", count: null }),
    ).toEqual({
      ok: true,
      output: '{"query":"eur usd","count":5}',
    });
  });
});

describe("strictSchema", () => {
  it("closes web_search's schema and makes count required but nullable", () => {
    vi.stubEnv("BRAVE_SEARCH_KEY", "key");
    const webSearch = getTools().find((t) => t.name === "web_search");

    expect(strictSchema(webSearch!.inputSchema)).toEqual({
      type: "object",
      properties: {
        query: { type: "string" },
        count: {
          anyOf: [
            {
              type: "integer",
              minimum: 1,
              maximum: 10,
              description: "How many results, 1 to 10",
            },
            { type: "null" },
          ],
        },
      },
      required: ["query", "count"],
      additionalProperties: false,
    });
  });
});
