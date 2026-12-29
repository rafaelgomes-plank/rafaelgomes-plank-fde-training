import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import AdminTicketsPage from "@/app/admin/tickets/page";
import { query } from "@/lib/db";
import { saveContacts, saveTickets } from "@/lib/tickets";
import { fromLogin, type Ticket } from "@/lib/unified";

async function render() {
  const { prelude } = await prerender(<AdminTicketsPage />);
  const html = await new Response(prelude).text();
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

const ticket = (id: string, secondsOld: number): Ticket => ({
  id,
  source: "github",
  title: `Ticket ${id}`,
  body: "",
  state: "open",
  assignee: null,
  team: null,
  labels: [],
  link: "https://github.com/acme/desk/issues/1",
  updatedAt: new Date(Date.now() - secondsOld * 1000).toISOString(),
  raw: {},
});

beforeEach(async () => {
  vi.stubEnv("GITHUB_TOKEN", "");
  for (const table of [
    "tickets",
    "ticket_syncs",
    "ticket_pulls",
    "contacts",
    "cache_reads",
  ]) {
    await query(`DELETE FROM ${table}`);
  }
});

afterEach(() => vi.unstubAllEnvs());

describe("AdminTicketsPage", () => {
  it("shows the last day's numbers, the tickets and the contacts, even without GitHub", async () => {
    await saveTickets([ticket("a", 2)], "webhook");
    await saveTickets([ticket("b", 80)], "pull");
    await saveTickets([ticket("c", 500)], "missed");
    await query(
      `INSERT INTO ticket_syncs (path, ticket, lag, at) VALUES ('webhook', 'old', 9000, now() - interval '25 hours')`,
    );
    await query(
      "INSERT INTO ticket_pulls VALUES ('github reconciliation', now())",
    );
    await saveTickets([{ ...ticket("d", 5), title: "Late invoice" }]);
    await saveContacts([{ ...fromLogin("ana"), phone: "415 555 0132" }]);

    await query(
      "INSERT INTO cache_reads (outcome, age) VALUES ('miss', NULL), ('hit', 180)",
    );

    const text = await render();

    expect(text).toContain("2 reads, 50% fresh hits, 3 min old");
    expect(text).toContain("No ticketing system is connected");
    expect(text).toMatch(/Tickets in the copy 4 /);
    expect(text).toMatch(/Median lag by webhook [23] s/);
    expect(text).toMatch(/Median lag by pull 8[01] s/);
    expect(text).toContain("Fixed by reconciliation 1 missed, 0 gone");
    expect(text).toContain("Ticket b");
    expect(text).toContain("team-finance: empty → finance");
    expect(text).toContain("ana");
    expect(text).toContain("phone-e164: 415 555 0132 → +14155550132");
  });

  it("says so when there is no data", async () => {
    const text = await render();

    expect(text.match(/No data yet/g)).toHaveLength(5);
    expect(text).toContain("No tickets yet.");
    expect(text).toContain("No contacts yet.");
  });
});
