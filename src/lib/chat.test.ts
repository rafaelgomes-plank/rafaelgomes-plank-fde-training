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
import { getTools } from "@/lib/tools";

const question: ChatMessage = {
  id: "m1",
  role: "user",
  parts: [{ type: "text", text: "Hi" }],
};

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "a");
  vi.stubEnv("OPENAI_API_KEY", "o");
  vi.stubEnv("CHAT_MODEL", undefined);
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
  const stream = await streamChat({ model, messages, tools: chatTools() });
  return readChunks(createUIMessageStreamResponse({ stream }));
}

describe("chatModel", () => {
  it.each([
    [undefined, "haiku", "claude-cli"],
    ["", "haiku", "claude-cli"],
    ["opus", "opus", "claude-cli"],
    ["claude-haiku-5-5", "claude-haiku-5-5", "anthropic"],
    ["claude-sonnet-5-5", "claude-sonnet-5-5", "anthropic"],
    ["gpt-5.4-mini", "gpt-5.4-mini", "openai"],
  ])("maps CHAT_MODEL %s to %s on %s", (value, modelId, provider) => {
    vi.stubEnv("CHAT_MODEL", value);

    expect(chatModel()).toMatchObject({
      modelId,
      provider: expect.stringContaining(provider),
    });
  });

  it("refuses an id that no list holds", () => {
    vi.stubEnv("CHAT_MODEL", "gpt-2");

    expect(() => chatModel()).toThrow(ChatUnavailableError);
  });

  it.each(["production", "preview"])("refuses the CLI on %s", (environment) => {
    vi.stubEnv("VERCEL_ENV", environment);

    expect(() => chatModel()).toThrow(ChatUnavailableError);
  });

  it.each([
    ["claude-haiku-5-5", "ANTHROPIC_API_KEY"],
    ["gpt-5.4-mini", "OPENAI_API_KEY"],
  ])("refuses %s without %s", (id, key) => {
    vi.stubEnv("CHAT_MODEL", id);
    vi.stubEnv(key, undefined);

    expect(() => chatModel()).toThrow(`${key} is not set`);
  });
});

describe("chatTools", () => {
  it("offers the registry's tools with their own schemas", () => {
    const tools = chatTools();

    expect(Object.keys(tools)).toEqual(getTools().map((tool) => tool.name));
    expect(tools.calculator.inputSchema).toBe(getTools()[0].input);
  });

  it("offers web_search only with its key", () => {
    expect(chatTools()).not.toHaveProperty("web_search");
    vi.stubEnv("BRAVE_SEARCH_KEY", "b");
    expect(chatTools()).toHaveProperty("web_search");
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
