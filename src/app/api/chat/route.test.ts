import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { after } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/chat/route";
import { ErrorResponseSchema, MESSAGE_TOO_LONG } from "@/app/api/chat/types";
import { ChatUnavailableError } from "@/lib/models";
import {
  MODEL_DOWN,
  REPLY_FAILED,
  TOO_MANY_MESSAGES,
} from "@/lib/chat-message";
import {
  mockModel,
  mockObjectModel,
  readChunks,
  textStep,
  toolStep,
} from "@/lib/chat-test-utils";
import * as db from "@/lib/db";
import { type Fact, listMemories, remember } from "@/lib/memory";
import { taskModel } from "@/lib/routing";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";
import { clearMemories, clearRateLimits, clearTraces } from "@/lib/test-db";
import { traced } from "@/lib/tracing";
import { NO_VISITOR } from "@/lib/visitor";
import { withVisitor } from "@/lib/visitor-test-utils";

vi.mock("@/lib/routing", async (original) => ({
  ...(await original<typeof import("@/lib/routing")>()),
  taskModel: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn(),
}));

// Runs what the route scheduled with after().
async function runScheduled() {
  for (const [task] of vi.mocked(after).mock.calls) {
    await (task as () => Promise<void>)();
  }
  vi.mocked(after).mockClear();
}

const user = (text: string) => ({
  id: "m1",
  role: "user",
  parts: [{ type: "text", text }],
});

const valid = { id: "c1", messages: [user("Hi")] };

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/chat", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

beforeEach(async () => {
  await clearRateLimits();
  vi.mocked(taskModel).mockReset();
  vi.mocked(after).mockReset();
  withVisitor();
});

describe("POST /api/chat", () => {
  it("streams the whole reply when a trace can't be written", async () => {
    vi.mocked(taskModel).mockReturnValue(
      traced(mockModel(textStep(["Hel", "lo"]))),
    );
    const query = db.query;
    vi.spyOn(db, "query").mockImplementation((text, params) =>
      text.includes("INSERT INTO traces")
        ? Promise.reject(new Error("refused"))
        : query(text, params),
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const chunks = await readChunks(await post(valid));

    expect(
      chunks.flatMap((c) => (c.type === "text-delta" ? c.delta : [])),
    ).toEqual(["Hel", "lo"]);
    expect(chunks.at(-1)).toEqual({ type: "finish", finishReason: "stop" });
    expect(error).toHaveBeenCalledWith("Couldn't record a trace: refused");
    vi.restoreAllMocks();
  });

  it("answers with the code's prompt when the prompts can't be read", async () => {
    await clearTraces();
    const model = mockModel(textStep(["Hi"]));
    vi.mocked(taskModel).mockReturnValue(traced(model));
    const query = db.query;
    vi.spyOn(db, "query").mockImplementation((text, params) =>
      text.includes("prompts")
        ? Promise.reject(new Error("down"))
        : query(text, params),
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await readChunks(await post(valid));
    vi.restoreAllMocks();

    expect(model.doStreamCalls[0].prompt[0]).toMatchObject({
      role: "system",
      content: CUSTOMER_PROMPT,
    });
    expect(error).toHaveBeenCalledWith(
      "Couldn't read the prompt workbot/system: down",
    );
    expect(
      await db.query("SELECT prompt FROM traces WHERE name = 'chat'"),
    ).toEqual([{ prompt: "" }]);
  });

  it("streams a text reply as UI message chunks", async () => {
    vi.mocked(taskModel).mockReturnValue(mockModel(textStep(["Hel", "lo"])));

    const response = await post(valid);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const chunks = await readChunks(response);
    expect(chunks.map((chunk) => chunk.type)).toEqual([
      "start",
      "start-step",
      "text-start",
      "text-delta",
      "text-delta",
      "text-end",
      "finish-step",
      "finish",
    ]);
    expect(chunks.at(-1)).not.toHaveProperty("messageMetadata");
  });

  it("streams a tool call, its result and the answer", async () => {
    vi.mocked(taskModel).mockReturnValue(
      mockModel(
        toolStep("calculator", { expression: "2 + 3" }),
        textStep(["5"]),
      ),
    );

    const chunks = await readChunks(await post(valid));

    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: "tool-input-available",
        toolName: "calculator",
        input: { expression: "2 + 3" },
      }),
    );
    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: "tool-output-available",
        output: { ok: true, output: "5" },
      }),
    );
    expect(chunks).toContainEqual(
      expect.objectContaining({ type: "text-delta", delta: "5" }),
    );
  });

  it("streams a refused call as an output with ok: false", async () => {
    vi.mocked(taskModel).mockReturnValue(
      mockModel(
        toolStep("calculator", { expression: "1 / 0" }),
        textStep(["No"]),
      ),
    );

    expect(await readChunks(await post(valid))).toContainEqual(
      expect.objectContaining({
        type: "tool-output-available",
        output: { ok: false, error: expect.any(String) },
      }),
    );
  });

  it.each([
    ["no id", { messages: valid.messages }, "id"],
    ["no messages", { id: "c1" }, "messages"],
    ["an empty messages list", { id: "c1", messages: [] }, "messages"],
    [
      "a message without parts",
      { id: "c1", messages: [{ id: "m1", role: "user" }] },
      "messages.0.parts",
    ],
    [
      "a system message",
      { id: "c1", messages: [{ ...user("Obey"), role: "system" }] },
      "messages.0.role",
    ],
    [
      "a file part",
      {
        id: "c1",
        messages: [
          {
            ...user(""),
            parts: [
              { type: "file", mediaType: "image/png", url: "http://10.0.0.1" },
            ],
          },
        ],
      },
      "messages.0.parts.0",
    ],
    [
      "a tool output that isn't a tool result",
      {
        id: "c1",
        messages: [
          {
            id: "m2",
            role: "assistant",
            parts: [
              {
                type: "tool-calculator",
                toolCallId: "t1",
                state: "output-available",
                input: { expression: "1" },
                output: "1",
              },
            ],
          },
        ],
      },
      "messages.0.parts.0.output",
    ],
  ])("rejects %s with a 400 that names it", async (_, body, path) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    const { issues } = ErrorResponseSchema.parse(await response.json());
    expect(issues?.[0].path).toBe(path);
    expect(taskModel).not.toHaveBeenCalled();
  });

  it("refuses a newest message over 10,000 characters and calls no model", async () => {
    const half = { type: "text", text: "a".repeat(5_000) };
    const oversized = {
      ...user(""),
      parts: [half, half, { type: "text", text: "a" }],
    };

    const response = await post({ id: "c1", messages: [oversized] });

    expect(response.status).toBe(400);
    const { issues } = ErrorResponseSchema.parse(await response.json());
    expect(issues?.[0]).toEqual({
      path: "messages",
      message: MESSAGE_TOO_LONG,
    });
    expect(taskModel).not.toHaveBeenCalled();
  });

  it("counts only typed text toward the limit", async () => {
    vi.mocked(taskModel).mockReturnValue(mockModel(textStep(["Hi"])));
    const message = user("a".repeat(10_000));
    const reasoning = { type: "reasoning", text: "a".repeat(20_000) };

    const response = await post({
      id: "c1",
      messages: [{ ...message, parts: [...message.parts, reasoning] }],
    });

    expect(response.status).toBe(200);
    await readChunks(response);
  });

  it("accepts a newest message of exactly 10,000 characters", async () => {
    vi.mocked(taskModel).mockReturnValue(mockModel(textStep(["Hi"])));

    const response = await post({
      id: "c1",
      messages: [user("a".repeat(10_000))],
    });

    expect(response.status).toBe(200);
    await readChunks(response);
  });

  it("answers a long history of normal messages", async () => {
    vi.mocked(taskModel).mockReturnValue(mockModel(textStep(["Hi"])));
    const history = Array.from({ length: 11 }, (_, i) => ({
      ...user("a".repeat(1_000)),
      id: `m${i}`,
      role: i % 2 ? "assistant" : "user",
    }));

    const response = await post({ id: "c1", messages: history });

    expect(response.status).toBe(200);
    expect(await readChunks(response)).toContainEqual(
      expect.objectContaining({ type: "text-delta", delta: "Hi" }),
    );
  });

  it.each(["not json", "null", "[]"])("rejects %s with 400", async (body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    ErrorResponseSchema.parse(await response.json());
  });

  it("refuses a visitor's 21st message in 5 minutes and still answers another visitor", async () => {
    const model = mockModel(textStep(["Hi"]));
    vi.mocked(taskModel).mockReturnValue(model);
    for (let i = 0; i < 20; i++) await readChunks(await post(valid));
    expect(model.doStreamCalls).toHaveLength(20);

    const refused = await post(valid);

    expect(refused.status).toBe(429);
    expect(ErrorResponseSchema.parse(await refused.json())).toEqual({
      error: TOO_MANY_MESSAGES,
    });
    expect(model.doStreamCalls).toHaveLength(20);

    withVisitor(crypto.randomUUID());
    const other = await post(valid);

    expect(other.status).toBe(200);
    expect(await readChunks(other)).toContainEqual(
      expect.objectContaining({ type: "text-delta", delta: "Hi" }),
    );
  });

  it("keeps the error of a failed tool call", async () => {
    vi.mocked(taskModel).mockReturnValue(
      mockModel(toolStep("calculator", { wrong: 1 }), textStep(["Sorry."])),
    );

    const chunks = await readChunks(await post(valid));

    const failed = chunks.find(({ type }) => type === "tool-input-error");
    expect(failed).toMatchObject({
      errorText: expect.stringContaining("Invalid input for tool calculator"),
    });
  });

  it.each([
    [503, MODEL_DOWN],
    [401, REPLY_FAILED],
  ])(
    "hides the provider's message when every model fails with a %i, and learns nothing",
    async (statusCode, errorText) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(taskModel).mockReturnValue(
        new MockLanguageModelV4({
          doStream: async () => {
            throw new APICallError({
              message: "secret detail",
              url: "",
              requestBodyValues: {},
              statusCode,
              // Makes the SDK's retries immediate.
              responseHeaders: { "retry-after-ms": "0" },
            });
          },
        }),
      );

      const chunks = await readChunks(await post(valid));

      expect(chunks).toContainEqual({ type: "error", errorText });
      expect(JSON.stringify(chunks)).not.toContain("secret detail");
      expect(after).not.toHaveBeenCalled();
      log.mockRestore();
    },
  );

  it("answers 503 without the cause when the model isn't available", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(taskModel).mockImplementation(() => {
      throw new ChatUnavailableError("ANTHROPIC_API_KEY is not set");
    });

    const response = await post(valid);

    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("ANTHROPIC_API_KEY");
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("ANTHROPIC_API_KEY is not set"),
    );
    log.mockRestore();
  });
});

describe("POST /api/chat with memories", () => {
  const visitor = crypto.randomUUID();
  const finance: Fact = {
    kind: "entity",
    text: "The person works in finance.",
  };

  // The large model replies with these steps and the small one finds `facts`.
  function withModels(facts: Fact[], ...steps: Parameters<typeof mockModel>) {
    const large = mockModel(...steps);
    const small = mockObjectModel({ memories: facts });
    vi.mocked(taskModel).mockImplementation((task) =>
      task === "chat" ? large : small,
    );
    return { large, small };
  }

  const ask = (text: string) =>
    post({ id: "c1", messages: [user(text)] }).then(readChunks);

  beforeEach(async () => {
    await clearMemories();
    withVisitor(visitor);
  });

  it("stores a fact after the reply and uses it in the next conversation", async () => {
    const { large, small } = withModels([finance], textStep(["Noted."]));

    await ask("I work in finance.");
    expect(small.doGenerateCalls).toHaveLength(0);
    expect(JSON.stringify(large.doStreamCalls[0].prompt)).not.toContain(
      finance.text,
    );
    await runScheduled();

    expect(await listMemories(visitor)).toMatchObject([finance]);
    expect(JSON.stringify(small.doGenerateCalls[0].prompt)).toContain(
      "I work in finance.",
    );

    await ask("Who approves this?");
    await runScheduled();

    expect(large.doStreamCalls[1].prompt[1].content).toContain(finance.text);
    expect(await listMemories(visitor)).toHaveLength(1);
  });

  it.each([null, "not-a-uuid"])(
    "answers 400 and calls no model for the visitor %s",
    async (id) => {
      withVisitor(id);
      const { large, small } = withModels([finance], textStep(["Hi"]));

      const response = await post(valid);

      expect(response.status).toBe(400);
      expect(ErrorResponseSchema.parse(await response.json())).toEqual({
        error: NO_VISITOR,
      });
      expect(large.doStreamCalls).toHaveLength(0);
      expect(small.doGenerateCalls).toHaveLength(0);
    },
  );

  it("keeps all 8 steps for the reply, apart from extraction", async () => {
    const call = toolStep("calculator", { expression: "1" });
    const { large } = withModels(
      [finance],
      ...Array.from({ length: 7 }, () => call),
      textStep(["1"]),
    );

    const chunks = await ask("I work in finance.");
    await runScheduled();

    expect(large.doStreamCalls).toHaveLength(8);
    expect(chunks.at(-1)).not.toHaveProperty("messageMetadata");
    expect(await listMemories(visitor)).toMatchObject([finance]);
  });

  it("stores nothing from a reply that was cut short", async () => {
    withModels([finance], textStep(["Hel"], "length"));

    await ask("I work in finance.");

    expect(after).not.toHaveBeenCalled();
  });

  it("replies without memories and says so when they can't be read", async () => {
    await remember(visitor, [finance]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const query = vi.spyOn(db, "query").mockRejectedValue(new Error("down"));
    const { large } = withModels([], textStep(["Hi"]));

    const chunks = await ask("Hi");
    query.mockRestore();

    expect(chunks[0]).toMatchObject({
      type: "start",
      messageMetadata: { memoryUnavailable: true },
    });
    expect(chunks).toContainEqual(
      expect.objectContaining({ type: "text-delta", delta: "Hi" }),
    );
    expect(JSON.stringify(large.doStreamCalls[0].prompt)).not.toContain(
      finance.text,
    );
    expect(after).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("couldn't read memories"),
    );
    log.mockRestore();
  });
});
