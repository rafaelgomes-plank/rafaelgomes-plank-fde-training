import { cookies } from "next/headers";
import { after } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/chat/route";
import { ErrorResponseSchema } from "@/app/api/chat/types";
import { chatModel, ChatUnavailableError } from "@/lib/chat";
import {
  mockModel,
  mockObjectModel,
  readChunks,
  textStep,
  toolStep,
} from "@/lib/chat-test-utils";
import * as db from "@/lib/db";
import { type Fact, listMemories, remember } from "@/lib/memory";
import { clearMemories } from "@/lib/test-db";
import { VISITOR_COOKIE } from "@/proxy";

vi.mock("@/lib/chat", async (original) => ({
  ...(await original<typeof import("@/lib/chat")>()),
  chatModel: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn(),
}));

function withVisitor(id: string | undefined) {
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) =>
      name === VISITOR_COOKIE && id ? { name, value: id } : undefined,
  } as unknown as Awaited<ReturnType<typeof cookies>>);
}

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

beforeEach(() => {
  vi.mocked(chatModel).mockReset();
  vi.mocked(after).mockReset();
  withVisitor(undefined);
});

describe("POST /api/chat", () => {
  it("streams a text reply as UI message chunks", async () => {
    vi.mocked(chatModel).mockReturnValue(mockModel(textStep(["Hel", "lo"])));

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
    vi.mocked(chatModel).mockReturnValue(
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
    vi.mocked(chatModel).mockReturnValue(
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
    expect(chatModel).not.toHaveBeenCalled();
  });

  it.each(["not json", "null", "[]"])("rejects %s with 400", async (body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    ErrorResponseSchema.parse(await response.json());
  });

  it("answers 503 without the cause when the model isn't available", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(chatModel).mockImplementation(() => {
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
    vi.mocked(chatModel).mockImplementation((size) =>
      size === "large" ? large : small,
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

    expect(large.doStreamCalls[1].prompt[0].content).toContain(finance.text);
    expect(await listMemories(visitor)).toHaveLength(1);
  });

  it.each([undefined, "not-a-uuid"])(
    "replies and stores nothing for the visitor %s",
    async (id) => {
      withVisitor(id);
      const { small } = withModels([finance], textStep(["Hi"]));

      const chunks = await ask("I work in finance.");
      await runScheduled();

      expect(chunks.at(-1)).toEqual({ type: "finish", finishReason: "stop" });
      expect(small.doGenerateCalls).toHaveLength(0);
      expect(await db.query("SELECT id FROM memories")).toEqual([]);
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
    expect(large.doStreamCalls[0].prompt[0].content).not.toContain(
      finance.text,
    );
    expect(after).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("couldn't read memories"),
    );
    log.mockRestore();
  });
});
