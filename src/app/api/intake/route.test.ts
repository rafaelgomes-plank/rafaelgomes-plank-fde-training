import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/intake/route";
import {
  ErrorResponseSchema,
  IntakeResponseSchema,
} from "@/app/api/intake/types";
import { track } from "@/lib/analytics";
import { ChatUnavailableError } from "@/lib/models";
import { mockObjectModel, scriptedModel } from "@/lib/chat-test-utils";
import { REQUEST_STORE_FULL_MESSAGE } from "@/lib/request-errors";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import { listRequests, MAX_STORED_REQUESTS } from "@/lib/requests";
import { taskModel } from "@/lib/routing";
import {
  addFillerRequests,
  clearRateLimits,
  clearRequests,
} from "@/lib/test-db";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/routing")>()),
  taskModel: vi.fn(),
}));

const message = "The label printer on floor 2 prints blank labels.";
const printer = {
  title: "Label printer on floor 2 prints blank labels",
  details: message,
  team: RequestTeam.Operations,
  priority: RequestPriority.High,
};

function postIntake(body: string, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/intake", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body,
    }),
  );
}

const send = (text: unknown) => postIntake(JSON.stringify({ message: text }));

const sendFrom = (forwardedFor: string) =>
  postIntake(JSON.stringify({ message }), { "x-forwarded-for": forwardedFor });

async function expectNothingFiled() {
  expect(await listRequests()).toEqual([]);
  expect(track).not.toHaveBeenCalled();
}

beforeEach(async () => {
  await clearRequests();
  await clearRateLimits();
  vi.mocked(track).mockClear();
  vi.mocked(taskModel).mockReset().mockReturnValue(mockObjectModel(printer));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.mocked(console.error).mockRestore();
});

describe("POST /api/intake", () => {
  it("returns 201 with the stored request and tracks it", async () => {
    const response = await send(message);

    expect(response.status).toBe(201);
    const data = IntakeResponseSchema.parse(await response.json());
    expect(data).toMatchObject(printer);
    expect(await listRequests()).toEqual([data]);
    expect(taskModel).toHaveBeenCalledExactlyOnceWith("triage");
    expect(track).toHaveBeenCalledExactlyOnceWith("request_submitted", {
      requestId: data.id,
      team: RequestTeam.Operations,
      priority: RequestPriority.High,
      channel: "api",
    });
  });

  it("still returns 201 when tracking fails", async () => {
    vi.mocked(track).mockRejectedValueOnce(new Error("down"));

    const response = await send(message);

    expect(response.status).toBe(201);
    const [stored] = await listRequests();
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      `Intake couldn't track request ${stored.id} (Error).`,
    );
  });

  it.each([
    ["isn't valid JSON", "{ not json"],
    ["is a string", '"hello"'],
    ["is an array", "[]"],
    ["is null", "null"],
  ])("returns 400 for a body that %s", async (_, body) => {
    const response = await postIntake(body);

    expect(response.status).toBe(400);
    ErrorResponseSchema.parse(await response.json());
    await expectNothingFiled();
  });

  it.each([
    ["missing", undefined],
    ["under 10 characters after trimming", "  printer  "],
    ["over 10,000 characters", "a".repeat(10_001)],
  ])("returns 422 for a message that is %s", async (_, text) => {
    const response = await send(text);

    expect(response.status).toBe(422);
    const data = ErrorResponseSchema.parse(await response.json());
    expect(data.issues?.map(({ path }) => path)).toEqual(["message"]);
    expect(taskModel).not.toHaveBeenCalled();
    await expectNothingFiled();
  });

  it.each([10, 10_000])(
    "accepts a message of %i characters",
    async (length) => {
      expect((await send("a".repeat(length))).status).toBe(201);
    },
  );

  it("returns 502 when the model's title is over 120 characters", async () => {
    vi.mocked(taskModel).mockReturnValue(
      mockObjectModel({ ...printer, title: "a".repeat(121) }),
    );

    const response = await send(message);

    expect(response.status).toBe(502);
    ErrorResponseSchema.parse(await response.json());
    await expectNothingFiled();
  });

  it("returns 503 when no model is set up", async () => {
    vi.mocked(taskModel).mockImplementation(() => {
      throw new ChatUnavailableError("ANTHROPIC_API_KEY is not set");
    });

    const response = await send(message);

    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("ANTHROPIC_API_KEY");
    await expectNothingFiled();
  });

  it("returns 503 when the model call fails", async () => {
    vi.mocked(taskModel).mockReturnValue(
      scriptedModel(() => {
        throw new Error("overloaded");
      }),
    );

    const response = await send(message);

    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("overloaded");
    expect(vi.mocked(console.error).mock.calls.join()).not.toContain(
      "overloaded",
    );
    await expectNothingFiled();
  });

  it("returns 503 when the store is full", async () => {
    await addFillerRequests(MAX_STORED_REQUESTS);

    const response = await send(message);

    expect(response.status).toBe(503);
    const data = ErrorResponseSchema.parse(await response.json());
    expect(data.error).toBe(REQUEST_STORE_FULL_MESSAGE);
    expect(track).not.toHaveBeenCalled();
  });

  it("refuses an address's 21st call in 5 minutes and still files for another", async () => {
    for (let i = 0; i < 20; i++) await sendFrom("203.0.113.1");
    expect(await listRequests()).toHaveLength(20);
    vi.mocked(taskModel).mockClear();

    const refused = await sendFrom("203.0.113.1, 198.51.100.7");

    expect(refused.status).toBe(429);
    ErrorResponseSchema.parse(await refused.json());
    expect(taskModel).not.toHaveBeenCalled();
    expect(await listRequests()).toHaveLength(20);

    const other = await sendFrom("203.0.113.2");

    expect(other.status).toBe(201);
    expect(await listRequests()).toHaveLength(21);
  });
});
