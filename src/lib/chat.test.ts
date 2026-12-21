import { createUIMessageStreamResponse } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  chatModel,
  chatTools,
  ChatUnavailableError,
  parseMessages,
  streamChat,
} from "@/lib/chat";
import type { ChatMessage } from "@/lib/chat-message";
import {
  mockModel,
  readChunks,
  textStep,
  toolStep,
} from "@/lib/chat-test-utils";
import { anthropic, claudeCli, openai } from "@/lib/providers";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";
import { customerTools } from "@/lib/tools";

const question: ChatMessage = {
  id: "m1",
  role: "user",
  parts: [{ type: "text", text: "Hi" }],
};

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "a");
  vi.stubEnv("OPENAI_API_KEY", "o");
  vi.stubEnv("CHAT_PROVIDER", undefined);
  vi.stubEnv("BRAVE_SEARCH_KEY", undefined);
  vi.stubEnv("VERCEL_ENV", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function replyChunks(
  model: ReturnType<typeof mockModel>,
  messages = [question],
) {
  const stream = await streamChat({
    model,
    messages,
    tools: chatTools(),
    prompt: CUSTOMER_PROMPT,
  });
  return readChunks(createUIMessageStreamResponse({ stream }));
}

describe("chatModel", () => {
  it.each([
    [undefined, "claude-cli", "haiku", "sonnet"],
    ["", "claude-cli", "haiku", "sonnet"],
    ["claude-cli", "claude-cli", "haiku", "sonnet"],
    ["anthropic", "anthropic", "claude-haiku-5-5", "claude-sonnet-5-5"],
    ["openai", "openai", "gpt-5.4-mini", "gpt-5.5"],
  ])(
    "maps CHAT_PROVIDER %s to %s with %s and %s",
    (value, name, small, large) => {
      vi.stubEnv("CHAT_PROVIDER", value);
      const provider = expect.stringContaining(name);

      expect(chatModel()).toMatchObject({ modelId: small, provider });
      expect(chatModel("small")).toMatchObject({ modelId: small, provider });
      expect(chatModel("large")).toMatchObject({ modelId: large, provider });
    },
  );

  it("offers no Opus model", () => {
    const ids = [claudeCli(), anthropic(), openai()].flatMap(({ models }) =>
      models.map(({ id }) => id),
    );

    expect(ids.join()).not.toContain("opus");
  });

  it("refuses an unknown provider", () => {
    vi.stubEnv("CHAT_PROVIDER", "gemini");

    expect(() => chatModel()).toThrow(ChatUnavailableError);
  });

  it.each(["production", "preview"])("refuses the CLI on %s", (environment) => {
    vi.stubEnv("VERCEL_ENV", environment);

    expect(() => chatModel()).toThrow(ChatUnavailableError);
  });

  it.each([
    ["anthropic", "ANTHROPIC_API_KEY"],
    ["openai", "OPENAI_API_KEY"],
  ])("refuses %s without %s", (name, key) => {
    vi.stubEnv("CHAT_PROVIDER", name);
    vi.stubEnv(key, undefined);

    expect(() => chatModel()).toThrow(`${key} is not set`);
  });
});

describe("chatTools", () => {
  it("offers only the customer tools, with their own schemas", () => {
    vi.stubEnv("BRAVE_SEARCH_KEY", "b");
    const tools = chatTools();

    expect(Object.keys(tools)).toEqual([
      "find",
      "ls",
      "cat",
      "grep",
      "calculator",
      "read_url",
    ]);
    const calculator = customerTools().find((t) => t.name === "calculator");
    expect(tools.calculator.inputSchema).toBe(calculator?.input);
  });

  it("reads the FAQ and the policies, and hides the other sections", async () => {
    const cat = customerTools().find((t) => t.name === "cat")!;

    expect(await cat.run({ path: "faq/warranty" })).toHaveProperty("ok", true);
    await expect(cat.run({ path: "people/payroll" })).rejects.toThrow(
      "There is no document at people/payroll",
    );
  });
});

describe("parseMessages", () => {
  it("doesn't echo the conversation in the issues", async () => {
    const result = await parseMessages(
      [
        { id: "m1", role: "user", parts: [{ type: "text", text: 5 }] },
        { id: "m2", role: "user", parts: [{ type: "text", text: "secret" }] },
      ],
      chatTools(),
    );

    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("accepts a saved call to a tool that is no longer offered", async () => {
    const result = await parseMessages(
      [
        question,
        {
          id: "m2",
          role: "assistant",
          parts: [
            {
              type: "tool-web_search",
              toolCallId: "t1",
              state: "output-available",
              input: { query: "x" },
              output: { ok: true, output: "found" },
            },
          ],
        },
      ],
      chatTools(),
    );

    expect(result.ok).toBe(true);
  });
});

describe("streamChat", () => {
  it("sends the system prompt, the tools and the token limit", async () => {
    const model = mockModel(textStep(["Hi"]));

    await replyChunks(model);

    const [call] = model.doStreamCalls;
    expect(call.maxOutputTokens).toBe(4096);
    expect(call.tools?.map((tool) => tool.name)).toContain("calculator");
    expect(call.prompt[0]).toMatchObject({
      role: "system",
      content: expect.stringContaining("You are WorkBot"),
    });
  });

  it("gives the model the tool's text, not the result object", async () => {
    const model = mockModel(
      toolStep("calculator", { expression: "2 + 3" }),
      toolStep("calculator", { expression: "1 / 0" }),
      textStep(["5"]),
    );

    await replyChunks(model);

    const outputs = model.doStreamCalls[2].prompt.flatMap((message) =>
      message.role === "tool"
        ? message.content.map((part) => "output" in part && part.output)
        : [],
    );
    expect(outputs).toEqual([
      { type: "text", value: "5" },
      { type: "error-text", value: expect.any(String) },
    ]);
  });

  it("leaves out Claude's signed thinking from earlier replies", async () => {
    const model = mockModel(textStep(["Hi"]));
    const signed = { anthropic: { signature: "s" } };

    await replyChunks(model, [
      question,
      {
        id: "m2",
        role: "assistant",
        parts: [
          { type: "reasoning", text: "Hmm", providerMetadata: signed },
          { type: "text", text: "Hello" },
        ],
      },
      { ...question, id: "m3" },
    ]);

    const [, , reply] = model.doStreamCalls[0].prompt;
    expect(reply).toMatchObject({
      role: "assistant",
      content: [{ type: "text", text: "Hello" }],
    });
  });

  it("stops after 8 steps and marks the reply as cut short", async () => {
    const model = mockModel(toolStep("calculator", { expression: "1" }));

    const chunks = await replyChunks(model);

    expect(model.doStreamCalls).toHaveLength(8);
    expect(chunks.at(-1)).toMatchObject({
      type: "finish",
      messageMetadata: { cutShort: true },
    });
  });

  it("marks a reply that hit the token limit as cut short", async () => {
    const chunks = await replyChunks(mockModel(textStep(["Hel"], "length")));

    expect(chunks.at(-1)).toMatchObject({
      messageMetadata: { cutShort: true },
    });
  });

  it("sends the note as a second system message", async () => {
    const model = mockModel(textStep(["Hi"]));
    const stream = await streamChat({
      model,
      messages: [question],
      tools: {},
      prompt: CUSTOMER_PROMPT,
      note: "The note.",
    });
    await readChunks(createUIMessageStreamResponse({ stream }));

    expect(model.doStreamCalls[0].prompt.slice(0, 2)).toMatchObject([
      { role: "system", content: CUSTOMER_PROMPT },
      { role: "system", content: "The note." },
    ]);
  });

  it.each([
    ["ends normally", textStep(["Hel", "lo"]), ["Hello"]],
    ["hits the token limit", textStep(["Hel"], "length"), []],
    ["fails", textStep(["Hel"], "error"), []],
    ["hits the step limit", toolStep("calculator", { expression: "1" }), []],
  ])("reports the text of a reply that %s", async (_, step, reported) => {
    const onFinished = vi.fn();
    const stream = await streamChat({
      model: mockModel(step),
      messages: [question],
      tools: chatTools(),
      prompt: CUSTOMER_PROMPT,
      onFinished,
    });
    await readChunks(createUIMessageStreamResponse({ stream }));

    expect(onFinished.mock.calls.flat()).toEqual(reported);
  });

  it("doesn't report a reply the reader cancelled", async () => {
    const onFinished = vi.fn();
    const stream = await streamChat({
      model: mockModel(textStep(["Hel", "lo"])),
      messages: [question],
      tools: {},
      prompt: CUSTOMER_PROMPT,
      onFinished,
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();

    expect(onFinished).not.toHaveBeenCalled();
  });

  it("leaves out a tool call that Stop cut off", async () => {
    const model = mockModel(textStep(["Hi"]));
    const parsed = await parseMessages(
      [
        question,
        {
          id: "m2",
          role: "assistant",
          parts: [
            { type: "step-start" },
            {
              type: "tool-calculator",
              toolCallId: "t1",
              state: "input-available",
              input: { expression: "1" },
            },
          ],
        },
        { ...question, id: "m3" },
      ],
      chatTools(),
    );
    if (!parsed.ok) throw new Error("expected valid messages");

    await replyChunks(model, parsed.messages);

    expect(model.doStreamCalls[0].prompt.map(({ role }) => role)).toEqual([
      "system",
      "user",
      "user",
    ]);
  });
});
