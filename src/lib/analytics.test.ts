import { cookies } from "next/headers";
import { after } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { track } from "@/lib/analytics";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import { VISITOR_COOKIE } from "@/proxy";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

const VISITOR = "8f0c5b8e-2d6a-4c1e-9b7a-3f5d2e1c0a9b";
const submitted = {
  requestId: "0b6f3c2e-6a4d-4f7e-8c1b-2a9d5e3f7c10",
  team: RequestTeam.Finance,
  priority: RequestPriority.High,
  source: "dashboards",
} as const;

function withVisitor(id: string | undefined) {
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) =>
      name === VISITOR_COOKIE && id ? { name, value: id } : undefined,
  } as unknown as Awaited<ReturnType<typeof cookies>>);
}

// Runs what track() scheduled with after().
async function runScheduled() {
  for (const [task] of vi.mocked(after).mock.calls) {
    await (task as () => Promise<void>)();
  }
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.mocked(after).mockReset();
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("POSTHOG_KEY", "phc_test");
  withVisitor(VISITOR);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("track", () => {
  it("sends the event after the response, as the visitor", async () => {
    await track("request_submitted", submitted);

    expect(fetchMock).not.toHaveBeenCalled();
    await runScheduled();

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://us.i.posthog.com/i/v0/e/");
    expect(JSON.parse(init?.body as string)).toMatchObject({
      api_key: "phc_test",
      event: "request_submitted",
      distinct_id: VISITOR,
      properties: submitted,
    });
  });

  it("does nothing without a POSTHOG_KEY", async () => {
    vi.stubEnv("POSTHOG_KEY", "");

    await track("request_submitted", submitted);

    expect(after).not.toHaveBeenCalled();
  });

  it("does nothing without a visitor cookie", async () => {
    withVisitor(undefined);

    await track("request_submitted", submitted);

    expect(after).not.toHaveBeenCalled();
  });

  it("does nothing for a visitor cookie that isn't a UUID", async () => {
    withVisitor("someone-else");

    await track("request_submitted", submitted);

    expect(after).not.toHaveBeenCalled();
  });

  it("logs and swallows an error while reading the cookie", async () => {
    vi.mocked(cookies).mockRejectedValue(new Error("no request scope"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      track("request_submitted", submitted),
    ).resolves.toBeUndefined();

    expect(after).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toContain("request_submitted");
  });

  it.each([
    ["a network error", () => fetchMock.mockRejectedValue(new Error("down"))],
    [
      "an error response",
      () => fetchMock.mockResolvedValue(new Response(null, { status: 500 })),
    ],
  ])("logs and swallows %s", async (_, fail) => {
    fail();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await track("request_submitted", submitted);
    await expect(runScheduled()).resolves.toBeUndefined();

    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toContain("request_submitted");
  });
});
