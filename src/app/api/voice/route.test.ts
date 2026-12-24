import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/voice/route";
import {
  ErrorResponseSchema,
  VoiceResponseSchema,
} from "@/app/api/voice/types";
import { track } from "@/lib/analytics";
import { ChatUnavailableError } from "@/lib/models";
import { scriptedModel } from "@/lib/chat-test-utils";
import { REQUEST_STORE_FULL_MESSAGE } from "@/lib/request-errors";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import { listRequests, MAX_STORED_REQUESTS } from "@/lib/requests";
import { taskModel } from "@/lib/routing";
import {
  addFillerRequests,
  clearRateLimits,
  clearRequests,
} from "@/lib/test-db";

import { NO_VISITOR } from "@/lib/visitor";
import { withVisitor } from "@/lib/visitor-test-utils";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
// Outside a request, run what the route defers right away.
vi.mock("next/server", () => ({
  after: (task: () => unknown) => void task(),
}));
vi.mock("@/lib/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/routing")>()),
  taskModel: vi.fn(),
}));

const report = "The label printer on floor 2 prints blank labels.";
const printer = {
  title: "Label printer on floor 2 prints blank labels",
  details: report,
  team: RequestTeam.Operations,
  priority: RequestPriority.High,
};
const turns = [{ speaker: "caller", text: report }];

const line = (say: string, done: boolean) => ({
  text: JSON.stringify({ say, done }),
});
const filing = () =>
  scriptedModel(line("Filing it.", true), { text: JSON.stringify(printer) });

function postVoice(body: string, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body,
    }),
  );
}

const send = (body: unknown) => postVoice(JSON.stringify(body));

const sendFrom = (forwardedFor?: string) =>
  postVoice(
    JSON.stringify({ turns }),
    forwardedFor ? { "x-forwarded-for": forwardedFor } : {},
  );

// A call of `count` turns, which starts and ends with the caller's.
const callOf = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    speaker: (count - index) % 2 ? "caller" : "workbot",
    text: "Yes.",
  }));

const withWorkbotTurn = (length: number) => [
  ...turns,
  { speaker: "workbot", text: "a".repeat(length) },
  ...turns,
];

async function expectNothingFiled() {
  expect(await listRequests()).toEqual([]);
  expect(track).not.toHaveBeenCalled();
}

beforeEach(async () => {
  withVisitor();
  await clearRequests();
  await clearRateLimits();
  vi.mocked(track).mockClear();
  vi.mocked(taskModel).mockReset().mockReturnValue(filing());
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.mocked(console.error).mockRestore();
});

describe("POST /api/voice", () => {
  it("answers 400 and calls no model without a visitor cookie", async () => {
    withVisitor(null);

    const response = await send({ turns });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: NO_VISITOR });
    expect(taskModel).not.toHaveBeenCalled();
    await expectNothingFiled();
  });

  it("returns 200 with WorkBot's question and files nothing", async () => {
    vi.mocked(taskModel).mockReturnValue(
      scriptedModel(line("Since when?", false)),
    );

    const response = await send({ turns });

    expect(response.status).toBe(200);
    expect(VoiceResponseSchema.parse(await response.json())).toEqual({
      say: "Since when?",
      done: false,
    });
    expect(taskModel).toHaveBeenCalledExactlyOnceWith("triage");
    await expectNothingFiled();
  });

  it("returns 201 with the filing line and request, and tracks it as voice", async () => {
    const response = await send({ turns });

    expect(response.status).toBe(201);
    const data = VoiceResponseSchema.parse(await response.json());
    expect(data).toMatchObject({ done: true, request: printer });
    expect(await listRequests()).toHaveLength(1);
    expect(track).toHaveBeenCalledExactlyOnceWith("request_submitted", {
      requestId: data.done && data.request.id,
      team: RequestTeam.Operations,
      priority: RequestPriority.High,
      channel: "voice",
    });
  });

  it("still returns 201 when tracking fails", async () => {
    vi.mocked(track).mockRejectedValueOnce(new Error("down"));

    expect((await send({ turns })).status).toBe(201);
  });

  it.each([
    ["isn't valid JSON", "{ not json"],
    ["is a string", '"hello"'],
    ["is an array", "[]"],
    ["is null", "null"],
  ])("returns 400 for a body that %s", async (_, body) => {
    const response = await postVoice(body);

    expect(response.status).toBe(400);
    ErrorResponseSchema.parse(await response.json());
    await expectNothingFiled();
  });

  it.each([
    ["has no turns", {}],
    ["has an empty list of turns", { turns: [] }],
    ["has an unknown speaker", { turns: [{ speaker: "bot", text: report }] }],
    ["has a blank turn", { turns: [{ speaker: "caller", text: "  " }] }],
    [
      "ends with WorkBot's turn",
      { turns: [...turns, { speaker: "workbot", text: "Since when?" }] },
    ],
    [
      "has caller words over 10,000 characters",
      {
        turns: [
          { speaker: "caller", text: "a".repeat(5_000) },
          { speaker: "workbot", text: "Go on." },
          { speaker: "caller", text: "b".repeat(5_001) },
        ],
      },
    ],
    ["has a 50,000-character WorkBot turn", { turns: withWorkbotTurn(50_000) }],
    ["has a WorkBot turn over 300 characters", { turns: withWorkbotTurn(301) }],
    ["has over 100 turns", { turns: callOf(101) }],
  ])("returns 422 for a call that %s", async (_, body) => {
    const response = await send(body);

    expect(response.status).toBe(422);
    const data = ErrorResponseSchema.parse(await response.json());
    expect(data.issues?.length).toBeGreaterThan(0);
    expect(taskModel).not.toHaveBeenCalled();
    await expectNothingFiled();
  });

  it("accepts caller words of exactly 10,000 characters", async () => {
    const response = await send({
      turns: [{ speaker: "caller", text: "a".repeat(10_000) }],
    });

    expect(response.status).toBe(201);
  });

  it.each([
    ["a WorkBot turn of exactly 300 characters", withWorkbotTurn(300)],
    ["exactly 100 turns", callOf(100)],
  ])("accepts a call with %s", async (_, turns) => {
    expect((await send({ turns })).status).toBe(201);
  });

  describe("rate limit", () => {
    async function useUp(forwardedFor?: string) {
      for (let call = 0; call < 60; call++) {
        expect((await sendFrom(forwardedFor)).status).toBe(200);
      }
      vi.mocked(taskModel).mockClear();
    }

    beforeEach(() => {
      vi.mocked(taskModel).mockImplementation(() =>
        scriptedModel(line("Since when?", false)),
      );
    });

    it("answers 429 and calls no model past 60 calls from an address", async () => {
      await useUp("203.0.113.1");

      const response = await sendFrom("203.0.113.1, 198.51.100.7");

      expect(response.status).toBe(429);
      ErrorResponseSchema.parse(await response.json());
      expect(taskModel).not.toHaveBeenCalled();
      expect((await sendFrom("203.0.113.2")).status).toBe(200);
    });

    it("counts callers without an address together", async () => {
      await useUp();

      expect((await sendFrom()).status).toBe(429);
    });
  });

  it("returns 502 when both lines are over 300 characters", async () => {
    vi.mocked(taskModel).mockReturnValue(
      scriptedModel(line("a".repeat(301), false), line("b".repeat(301), false)),
    );

    const response = await send({ turns });

    expect(response.status).toBe(502);
    ErrorResponseSchema.parse(await response.json());
    await expectNothingFiled();
  });

  it("returns 502 when intake can't file the request", async () => {
    vi.mocked(taskModel).mockReturnValue(
      scriptedModel(line("Filing it.", true), {
        text: JSON.stringify({ ...printer, title: "a".repeat(121) }),
      }),
    );

    expect((await send({ turns })).status).toBe(502);
    await expectNothingFiled();
  });

  it("returns 503 when no model is set up", async () => {
    vi.mocked(taskModel).mockImplementation(() => {
      throw new ChatUnavailableError("ANTHROPIC_API_KEY is not set");
    });

    const response = await send({ turns });

    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("ANTHROPIC_API_KEY");
    await expectNothingFiled();
  });

  it("returns 503 when the model call fails, without its message", async () => {
    vi.mocked(taskModel).mockReturnValue(
      scriptedModel(() => {
        throw new Error("overloaded");
      }),
    );

    const response = await send({ turns });

    expect(response.status).toBe(503);
    expect(vi.mocked(console.error).mock.calls.join()).not.toContain(
      "overloaded",
    );
    await expectNothingFiled();
  });

  it("returns 503 when the store is full", async () => {
    await addFillerRequests(MAX_STORED_REQUESTS);

    const response = await send({ turns });

    expect(response.status).toBe(503);
    const data = ErrorResponseSchema.parse(await response.json());
    expect(data.error).toBe(REQUEST_STORE_FULL_MESSAGE);
    expect(track).not.toHaveBeenCalled();
  });
});
