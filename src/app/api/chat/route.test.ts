import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/chat/route";
import { ErrorResponseSchema } from "@/app/api/chat/types";
import { chatModel, ChatUnavailableError } from "@/lib/chat";
import {
  mockModel,
  readChunks,
  textStep,
  toolStep,
} from "@/lib/chat-test-utils";

vi.mock("@/lib/chat", async (original) => ({
  ...(await original<typeof import("@/lib/chat")>()),
  chatModel: vi.fn(),
}));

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
