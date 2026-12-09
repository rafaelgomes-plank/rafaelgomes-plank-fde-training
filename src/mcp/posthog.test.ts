import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { posthogServer } from "@/mcp/posthog";

const NOW = new Date("2026-12-09T15:00:00.000Z");

const submitted = {
  id: "0193a1b2",
  event: "request_submitted",
  distinct_id: "visitor-1",
  timestamp: "2026-12-09T14:58:00.000Z",
  elements_chain: "",
  properties: {
    requestId: "42",
    team: "support",
    priority: "normal",
    $lib: "web",
    $ip: "203.0.113.7",
    $browser: "Chrome",
  },
};

function fakeFetch(bodies: Record<string, unknown>, status = 200) {
  const requests: { url: URL; headers: Headers }[] = [];
  const fetch = vi.fn(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      requests.push({ url, headers: new Headers(init?.headers) });
      const body = bodies[url.pathname] ?? { results: [] };
      return new Response(JSON.stringify(body), { status });
    },
  );
  return { fetch: fetch as unknown as typeof globalThis.fetch, requests };
}

async function connect(fetch: typeof globalThis.fetch) {
  const client = new Client({ name: "test", version: "1.0.0" });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await posthogServer({
    host: "https://posthog.test",
    projectId: "123",
    key: "phx_test",
    fetch,
  }).connect(serverTransport);
  await client.connect(clientTransport);

  return async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const [content] = result.content as { text: string }[];
    return { isError: Boolean(result.isError), text: content.text };
  };
}

const EVENTS = "/api/projects/123/events/";
const DEFINITIONS = "/api/projects/123/event_definitions/";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("get-events", () => {
  it("returns events without PostHog's $ properties", async () => {
    const call = await connect(
      fakeFetch({ [EVENTS]: { results: [submitted] } }).fetch,
    );

    const result = await call("get-events");

    expect(JSON.parse(result.text)).toEqual({
      events: [
        {
          event: "request_submitted",
          visitor: "visitor-1",
          timestamp: "2026-12-09T14:58:00.000Z",
          properties: { requestId: "42", team: "support", priority: "normal" },
        },
      ],
    });
  });

  it("filters by name, visitor and time window", async () => {
    const { fetch, requests } = fakeFetch({});
    const call = await connect(fetch);

    await call("get-events", {
      event: "request_viewed",
      visitor: "visitor-1",
      after: "2026-12-09T14:00:00Z",
      before: "2026-12-09T15:00:00Z",
      limit: 10,
    });

    expect(Object.fromEntries(requests[0].url.searchParams)).toEqual({
      event: "request_viewed",
      distinct_id: "visitor-1",
      after: "2026-12-09T14:00:00Z",
      before: "2026-12-09T15:00:00Z",
      limit: "10",
    });
  });

  it("asks for 50 events by default", async () => {
    const { fetch, requests } = fakeFetch({});
    const call = await connect(fetch);

    await call("get-events");

    expect(Object.fromEntries(requests[0].url.searchParams)).toEqual({
      limit: "50",
    });
  });

  it.each([{ limit: 101 }, { limit: 0 }, { after: "yesterday" }])(
    "rejects %j",
    async (args) => {
      const { fetch } = fakeFetch({});
      const call = await connect(fetch);

      expect((await call("get-events", args)).isError).toBe(true);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("reports PostHog's error status", async () => {
    const call = await connect(fakeFetch({}, 401).fetch);

    expect(await call("get-events")).toEqual({
      isError: true,
      text: "PostHog answered 401",
    });
  });
});

it("get-event-definitions lists event names with when they were last seen", async () => {
  const call = await connect(
    fakeFetch({
      [DEFINITIONS]: {
        results: [
          {
            id: "a",
            name: "request_submitted",
            volume_30_day: 12,
            last_seen_at: "2026-12-09T14:58:00Z",
          },
          { id: "b", name: "$pageview", last_seen_at: null },
        ],
      },
    }).fetch,
  );

  expect(JSON.parse((await call("get-event-definitions")).text)).toEqual({
    events: [
      { name: "request_submitted", lastSeenAt: "2026-12-09T14:58:00Z" },
      { name: "$pageview", lastSeenAt: null },
    ],
  });
});

describe("check-event-fired", () => {
  it("says when the event was captured", async () => {
    const call = await connect(
      fakeFetch({ [EVENTS]: { results: [submitted] } }).fetch,
    );

    expect(
      (await call("check-event-fired", { event: "request_submitted" })).text,
    ).toBe(
      "Yes: request_submitted was captured in the last 5 minutes, most recently at 2026-12-09T14:58:00.000Z.",
    );
  });

  it("says when it wasn't captured", async () => {
    const call = await connect(fakeFetch({}).fetch);

    expect(
      (await call("check-event-fired", { event: "request_viewed", minutes: 1 }))
        .text,
    ).toBe("No: request_viewed was not captured in the last 1 minute.");
  });

  it("looks back N minutes, 5 by default", async () => {
    const { fetch, requests } = fakeFetch({});
    const call = await connect(fetch);

    await call("check-event-fired", { event: "request_viewed" });
    await call("check-event-fired", { event: "request_viewed", minutes: 30 });

    expect(requests.map((r) => r.url.searchParams.get("after"))).toEqual([
      "2026-12-09T14:55:00.000Z",
      "2026-12-09T14:30:00.000Z",
    ]);
  });
});

it("builds PostHog URLs and returns the expected shapes", async () => {
  const { fetch, requests } = fakeFetch({
    [EVENTS]: { results: [submitted] },
    [DEFINITIONS]: {
      results: [{ name: "request_submitted", last_seen_at: null }],
    },
  });
  const call = await connect(fetch);

  const events = JSON.parse(
    (await call("get-events", { event: "request_submitted" })).text,
  );
  const definitions = JSON.parse((await call("get-event-definitions")).text);
  const fired = (
    await call("check-event-fired", { event: "request_submitted" })
  ).text;

  expect(requests.map((r) => r.url.href)).toEqual([
    "https://posthog.test/api/projects/123/events/?event=request_submitted&limit=50",
    "https://posthog.test/api/projects/123/event_definitions/?limit=500",
    "https://posthog.test/api/projects/123/events/?event=request_submitted&after=2026-12-09T14%3A55%3A00.000Z&limit=1",
  ]);
  expect(requests.map((r) => r.headers.get("Authorization"))).toEqual(
    Array(3).fill("Bearer phx_test"),
  );
  expect(events).toEqual({
    events: [
      {
        event: expect.any(String),
        visitor: expect.any(String),
        timestamp: expect.any(String),
        properties: expect.any(Object),
      },
    ],
  });
  expect(definitions).toEqual({
    events: [{ name: expect.any(String), lastSeenAt: null }],
  });
  expect(fired).toMatch(/^Yes: .+\.$/);
});
