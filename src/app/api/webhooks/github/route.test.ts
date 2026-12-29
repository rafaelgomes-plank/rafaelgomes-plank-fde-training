import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/webhooks/github/route";
import { query } from "@/lib/db";
import { listTickets, ticketStats } from "@/lib/tickets";

const SECRET = "secret";

const issue = {
  number: 7,
  title: "Lights out",
  body: null,
  state: "open",
  assignees: [{ login: "ana" }],
  labels: [{ name: "door" }],
  updated_at: "2026-12-02T10:00:00Z",
};

const delivery = (changes = {}, action = "edited") => ({
  action,
  repository: { full_name: "Acme/desk" },
  issue: { ...issue, ...changes },
});

function send(body: unknown, headers: Record<string, string> = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const hash = createHmac("sha256", SECRET).update(text).digest("hex");
  return POST(
    new Request("http://localhost/api/webhooks/github", {
      method: "POST",
      body: text,
      headers: {
        "x-github-event": "issues",
        "x-hub-signature-256": `sha256=${hash}`,
        ...headers,
      },
    }),
  );
}

const logged = () => query("SELECT path, ticket FROM ticket_syncs");

beforeEach(async () => {
  vi.stubEnv("GITHUB_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("GITHUB_REPO", "acme/desk");
  await query("DELETE FROM tickets");
  await query("DELETE FROM ticket_syncs");
});

afterEach(() => vi.unstubAllEnvs());

describe("POST /api/webhooks/github", () => {
  it("saves a delivery once, with its lag, whatever the labels' shape", async () => {
    const updated_at = new Date(Date.now() - 2000).toISOString();

    const response = await send(delivery({ updated_at }));
    const repeated = await send(delivery({ updated_at, labels: ["door"] }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "github#7" });
    expect(repeated.status).toBe(200);
    expect(await listTickets()).toMatchObject([
      { id: "github#7", assignee: "ana", labels: ["door"] },
    ]);
    expect(await logged()).toHaveLength(1);
    const { webhookLag } = await ticketStats();
    expect(webhookLag).toBeGreaterThanOrEqual(2);
    expect(webhookLag).toBeLessThan(10);
  });

  it("keeps the newer version when an older delivery arrives late", async () => {
    await send(delivery({ state: "closed" }));

    const late = { updated_at: "2026-12-01T10:00:00Z" };
    expect((await send(delivery(late))).status).toBe(200);

    expect(await listTickets()).toMatchObject([{ state: "closed" }]);
    expect(await logged()).toHaveLength(1);
  });

  it("drops a deleted issue's ticket", async () => {
    await send(delivery());

    expect((await send(delivery({}, "deleted"))).status).toBe(200);

    expect(await listTickets()).toEqual([]);
    expect(await logged()).toHaveLength(2);
  });

  it.each([
    [204, "another event", delivery(), { "x-github-event": "ping" }],
    [
      204,
      "another repository",
      { ...delivery(), repository: { full_name: "acme/other" } },
      {},
    ],
    [400, "a body that isn't JSON", "{", {}],
    [
      401,
      "a wrong signature",
      delivery(),
      { "x-hub-signature-256": "sha256=0" },
    ],
    [
      401,
      "a wrong signature of the right length",
      delivery(),
      { "x-hub-signature-256": `sha256=${"0".repeat(64)}` },
    ],
    [422, "a body that isn't an issue", { ...delivery(), issue: {} }, {}],
  ])(
    "answers %i to %s, and saves nothing",
    async (status, _, body, headers) => {
      expect((await send(body, headers)).status).toBe(status);
      expect(await listTickets()).toEqual([]);
    },
  );

  it.each(["GITHUB_WEBHOOK_SECRET", "GITHUB_REPO"])(
    "answers 503 without %s",
    async (name) => {
      vi.stubEnv(name, "");

      expect((await send(delivery())).status).toBe(503);
    },
  );
});
