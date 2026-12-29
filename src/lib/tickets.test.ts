import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { query } from "@/lib/db";
import { fileDocument } from "@/lib/documents";
import { connectMcp } from "@/lib/mcp";
import { RequestPriority, RequestStatus } from "@/lib/request-model";
import { updateRequest } from "@/lib/requests";
import { clearRequests } from "@/lib/test-db";
import {
  commentOnTicket,
  fileTicket,
  lastPull,
  listContacts,
  listTickets,
  mapContacts,
  mapRequests,
  saveContacts,
  saveDelivery,
  saveTickets,
  searchContacts,
  pullTickets,
  reconcileTickets,
  signed,
  ticketStats,
} from "@/lib/tickets";
import { type Contact, fromIssue } from "@/lib/unified";

const PAGE_SIZE = 2;

const github = vi.hoisted(() => ({
  issues: [] as {
    number: number;
    state: string;
    updated_at: string;
    body?: string;
    title?: string;
  }[],
  comments: [] as { body: string; html_url: string }[],
  sinces: [] as (string | undefined)[],
  down: false,
  duringRead: undefined as (() => Promise<unknown>) | undefined,
  // What happens to the next write.
  next: "works" as "works" | "is refused" | "loses its reply",
}));

vi.mock("@/lib/github", () => ({
  githubConfig: () => ({ token: "token", owner: "acme", repo: "desk" }),
  connectGithub: connectFake,
}));

function listIssues({ since = "", after = "0" }) {
  const changed = github.issues
    .filter((issue) => issue.updated_at >= since)
    .sort((a, b) => a.updated_at.localeCompare(b.updated_at));
  const end = Number(after) + PAGE_SIZE;
  return {
    issues: changed.slice(Number(after), end).map((issue) => ({
      title: `Ticket ${issue.number}`,
      ...issue,
      user: "luis",
      assignees: ["ana"],
      labels: ["door"],
    })),
    pageInfo: { hasNextPage: end < changed.length, endCursor: `${end}` },
  };
}

const CONFIG = { token: "token", owner: "acme", repo: "desk" };
const LINK = "https://github.com/acme/desk/issues";

function write(save: () => string) {
  const { next } = github;
  github.next = "works";
  if (next === "is refused") throw new Error("Forbidden");
  const url = save();
  if (next === "loses its reply") throw new Error("Timed out");
  return {
    content: [{ type: "text" as const, text: JSON.stringify({ url }) }],
  };
}

async function connectFake() {
  const server = new McpServer({ name: "github", version: "1.0.0" });
  const inputSchema = {
    since: z.string().optional(),
    after: z.string().optional(),
  };
  server.registerTool("list_issues", { inputSchema }, async (args) => {
    await github.duringRead?.();
    github.sinces.push(args.since);
    // Fails on the second page, after the first one arrived.
    if (github.down && args.after) throw new Error("GitHub is down");
    const text = JSON.stringify(listIssues(args));
    return { content: [{ type: "text", text }] };
  });
  server.registerTool(
    "issue_write",
    { inputSchema: { body: z.string() } },
    ({ body }) =>
      write(() => {
        const number = github.issues.length + 1;
        const updated_at = new Date().toISOString();
        github.issues.push({ number, state: "OPEN", updated_at, body });
        return `${LINK}/${number}`;
      }),
  );
  server.registerTool(
    "add_issue_comment",
    { inputSchema: { issue_number: z.number(), body: z.string() } },
    ({ issue_number, body }) =>
      write(() => {
        const html_url = `${LINK}/${issue_number}#issuecomment-${github.comments.length + 1}`;
        github.comments.push({ body, html_url });
        return html_url;
      }),
  );
  server.registerTool("issue_read", {}, () => ({
    content: [{ type: "text", text: JSON.stringify(github.comments) }],
  }));
  const [client, other] = InMemoryTransport.createLinkedPair();
  await server.connect(other);
  return connectMcp(client);
}

const secondsAgo = (seconds: number) =>
  new Date(Date.now() - seconds * 1000).toISOString();

const change = (number: number, updated_at: string) => {
  github.issues[number - 1] = { number, state: "CLOSED", updated_at };
};

const states = async () =>
  (await listTickets()).map(({ id, state }) => [id, state]);

beforeEach(async () => {
  github.issues = [1, 2, 3].map((number) => ({
    number,
    state: "OPEN",
    updated_at: `2026-12-0${number}T10:00:00Z`,
  }));
  github.comments = [];
  github.sinces = [];
  github.down = false;
  github.duringRead = undefined;
  github.next = "works";
  await query("DELETE FROM tickets");
  await query("DELETE FROM ticket_pulls");
  await query("DELETE FROM ticket_syncs");
  await query("DELETE FROM filings");
});

describe("pullTickets", () => {
  it("stores every issue on the first pull, then only asks for the changed ones", async () => {
    expect(await pullTickets()).toBe(3);

    expect(github.sinces).toEqual([undefined, undefined]);
    expect((await listTickets())[0]).toEqual({
      id: "github#3",
      title: "Ticket 3",
      state: "open",
      assignee: "ana",
      team: null,
      changes: [],
      labels: ["door"],
      link: "https://github.com/acme/desk/issues/3",
    });

    change(1, secondsAgo(80));
    await pullTickets();

    expect(github.sinces).toHaveLength(3);
    expect(await states()).toEqual([
      ["github#1", "closed"],
      ["github#3", "open"],
      ["github#2", "open"],
    ]);
  });

  it("brings a change whose delivery was lost, even after a newer delivery", async () => {
    await pullTickets();
    change(1, secondsAgo(80));
    await saveDelivery(
      "edited",
      {
        number: 3,
        title: "Ticket 3",
        state: "open",
        assignees: [],
        updated_at: secondsAgo(10),
      },
      "acme/desk",
    );

    await pullTickets();

    expect(await states()).toContainEqual(["github#1", "closed"]);
  });

  it("records the time of a pull that finds nothing", async () => {
    github.issues = [];

    expect(await pullTickets()).toBe(0);

    expect(await lastPull()).toBeDefined();
  });

  it("keeps the copy and its time when a pull fails", async () => {
    await pullTickets();
    const pulledAt = await lastPull();
    github.issues = github.issues.map((issue) => ({
      ...issue,
      state: "CLOSED",
      updated_at: secondsAgo(issue.number),
    }));
    github.down = true;

    await expect(pullTickets()).rejects.toThrow("GitHub is down");

    expect((await states()).map(([, state]) => state)).toEqual([
      "open",
      "open",
      "open",
    ]);
    expect(await lastPull()).toBe(pulledAt);
  });
});

describe("ticketStats", () => {
  it("measures the changes a later pull brings, never the first pull's", async () => {
    await pullTickets();

    expect(await ticketStats()).toMatchObject({ size: 3, pullLag: null });

    change(1, secondsAgo(80));
    await pullTickets();
    // The overlap brings the same version again, which isn't a change.
    await pullTickets();

    const { pullLag } = await ticketStats();
    expect(pullLag).toBeGreaterThan(79);
    expect(pullLag).toBeLessThan(90);
    expect(await query("SELECT ticket FROM ticket_syncs")).toHaveLength(1);
  });
});

describe("reconcileTickets", () => {
  it("logs and fixes an unseen change and a vanished issue", async () => {
    await pullTickets();
    await query("UPDATE tickets SET raw = '{}'");
    // Before the last pull, so the next one doesn't ask for it.
    change(1, "2026-12-02T12:00:00Z");
    github.issues.splice(1, 1);

    expect(await reconcileTickets()).toBe(2);

    expect(await states()).toEqual([
      ["github#3", "open"],
      ["github#1", "closed"],
    ]);
    expect(await ticketStats()).toMatchObject({
      reconciled: true,
      missed: 1,
      gone: 1,
    });
    expect(await query("SELECT id FROM tickets WHERE raw = '{}'")).toEqual([]);
  });

  it("applies the rules to a ticket saved before they existed", async () => {
    github.issues = [
      { number: 1, state: "OPEN", updated_at: secondsAgo(80), title: "Refund" },
    ];
    await reconcileTickets();
    await query("UPDATE tickets SET team = NULL, changes = '[]'");

    await reconcileTickets();

    expect(await listTickets()).toMatchObject([
      { team: "support", changes: [{ rule: "team-support" }] },
    ]);
  });

  it("keeps a ticket that changed after the read began, and every request", async () => {
    await pullTickets();
    await saveRequest();
    await mapRequests();
    github.issues.splice(1, 1);
    github.duringRead = () =>
      query("UPDATE tickets SET updated_at = now() WHERE id = 'github#2'");

    await reconcileTickets();

    expect(await ticketStats()).toMatchObject({ size: 4, gone: 0 });
  });
});

const saveRequest = () =>
  fileDocument(
    {
      title: "Damaged delivery",
      details: "The monitor is broken.",
      team: "support",
      priority: RequestPriority.Normal,
    },
    {
      name: "email.pdf",
      kind: "email",
      record: { sender: "Dana Ruiz <dana@acme.example>" },
      confidence: {},
      review: [],
    },
  );

describe("mapRequests and mapContacts", () => {
  beforeEach(async () => {
    await clearRequests();
    await query("DELETE FROM contacts");
  });

  it("follow a request's changes, and collect the people on tickets and documents", async () => {
    const { request } = await saveRequest();
    await mapRequests();
    await updateRequest(request.id, { status: RequestStatus.Done });
    await mapRequests();
    await pullTickets();
    await mapContacts();

    expect(await states()).toContainEqual([`workbot#${request.id}`, "closed"]);
    expect((await listContacts()).map(({ id }) => id)).toEqual([
      "github#ana",
      "document#dana@acme.example",
      "github#luis",
    ]);
  });
});

describe("saveTickets", () => {
  it("never replaces a ticket with an older version", async () => {
    const version = (state: string, updated_at: string) =>
      fromIssue(
        { number: 1, title: "Lights out", state, assignees: [], updated_at },
        CONFIG,
      );
    await saveTickets([version("closed", "2026-12-02T10:00:00Z")]);

    await saveTickets([version("open", "2026-12-01T10:00:00Z")]);

    expect(await states()).toEqual([["github#1", "closed"]]);
    expect(await query("SELECT raw->>'state' AS state FROM tickets")).toEqual([
      { state: "closed" },
    ]);
  });
});

describe("saveTickets", () => {
  it("gives a ticket without a team one from its title, and records it", async () => {
    const issue = (number: number, title: string) =>
      fromIssue(
        {
          number,
          title,
          state: "open",
          assignees: [],
          updated_at: secondsAgo(9),
        },
        { owner: "acme", repo: "desk" },
      );
    await saveTickets([
      issue(1, "Refund the payment"),
      issue(2, "Broken door"),
    ]);

    const tickets = await listTickets();

    expect(tickets.find(({ id }) => id === "github#1")).toMatchObject({
      team: "finance",
      changes: [
        { rule: "team-finance", field: "team", from: null, to: "finance" },
      ],
    });
    expect(tickets.find(({ id }) => id === "github#2")).toMatchObject({
      team: null,
      changes: [],
    });
  });
});

describe("saveContacts", () => {
  const contact: Contact = {
    id: "document#dana@acme.example",
    source: "document",
    name: null,
    company: "Northwind",
    email: "dana@acme.example",
    phone: null,
    raw: { kind: "invoice" },
  };

  beforeEach(async () => {
    await query("DELETE FROM contacts");
  });

  it("fills only what a contact lacks, in one save or a later one", async () => {
    await saveContacts([contact, { ...contact, name: "Dana Ruiz" }]);
    await saveContacts([
      { ...contact, name: "D. Ruiz", company: "Other", phone: "555 0100" },
    ]);

    expect(await searchContacts("ruiz ACME northw")).toEqual([
      {
        id: contact.id,
        source: "document",
        name: "Dana Ruiz",
        company: "Northwind",
        email: "dana@acme.example",
        phone: "555 0100",
        changes: [],
      },
    ]);
    expect(await searchContacts("ruiz other")).toEqual([]);
    expect(await query("SELECT raw FROM contacts")).toEqual([
      { raw: contact.raw },
    ]);
  });

  it("records what the rules changed once, and lets a named company replace a guessed one", async () => {
    const unnamed = { ...contact, company: null, phone: "(415) 555-0132" };
    const phoneChange = {
      rule: "phone-e164",
      field: "phone",
      from: "(415) 555-0132",
      to: "+14155550132",
    };
    await saveContacts([unnamed]);
    await saveContacts([unnamed]);

    expect(await listContacts()).toMatchObject([
      {
        company: "Acme",
        phone: "+14155550132",
        changes: [
          phoneChange,
          {
            rule: "company-from-email",
            field: "company",
            from: null,
            to: "Acme",
          },
        ],
      },
    ]);

    await saveContacts([contact]);

    expect(await listContacts()).toMatchObject([
      { company: "Northwind", changes: [phoneChange] },
    ]);
  });

  it("cleans a contact saved before the rules existed", async () => {
    await query(
      `INSERT INTO contacts (id, source, phone, raw) VALUES ($1, 'document', '415 555 0132', '{}')`,
      [contact.id],
    );

    await saveContacts([contact]);

    expect(await listContacts()).toMatchObject([{ phone: "+14155550132" }]);
  });

  it("keeps 2 contacts without an email apart", async () => {
    await saveContacts(
      ["1", "2"].map((id) => ({
        ...contact,
        id: `document#${id}`,
        email: null,
      })),
    );

    expect(await searchContacts("northwind")).toHaveLength(2);
  });
});

const LIGHTS = { title: "Lights out", body: "Bay 4 is dark.", key: "REQ-88" };
const FILED = { number: 4, link: `${LINK}/4` };

const file = () => fileTicket(CONFIG, LIGHTS);

// As if WorkBot had stopped before it saved the result, 6 minutes ago.
const crash = () =>
  query(
    `UPDATE filings SET number = NULL, link = NULL,
       claimed_at = now() - interval '6 minutes', attempted_at = now() - interval '6 minutes'`,
  );

describe("fileTicket", () => {
  it("files one signed issue per key and returns it again", async () => {
    expect(await file()).toEqual({ ...FILED, repeated: false });
    expect(await file()).toEqual({ ...FILED, repeated: true });

    expect(github.issues.slice(3).map(({ body }) => body)).toEqual([
      "Bay 4 is dark.\n\nFiled by WorkBot (REQ-88).",
    ]);
  });

  it("files once when 2 calls arrive together", async () => {
    await Promise.allSettled([file(), file()]);

    expect(github.issues).toHaveLength(4);
  });

  it("reports a write in progress", async () => {
    await query("INSERT INTO filings (kind, key) VALUES ('ticket', 'REQ-88')");

    await expect(file()).rejects.toThrow("in progress");

    expect(github.issues).toHaveLength(3);
  });

  it("files after a write that GitHub refused", async () => {
    github.next = "is refused";

    await expect(file()).rejects.toThrow("Forbidden");

    expect(await file()).toEqual({ ...FILED, repeated: false });
  });

  it("finds the issue when its reply was lost", async () => {
    github.next = "loses its reply";

    await expect(file()).rejects.toThrow("Timed out");

    expect(await file()).toEqual({ ...FILED, repeated: true });
    expect(github.issues).toHaveLength(4);
  });

  it("finds the issue that a crashed call filed", async () => {
    await file();
    await crash();

    expect(await file()).toEqual({ ...FILED, repeated: true });
    expect(github.issues).toHaveLength(4);
  });

  it("takes over a crashed call that never reached GitHub", async () => {
    await file();
    github.issues.pop();
    await crash();

    expect(await file()).toEqual({ ...FILED, repeated: false });
  });
});

describe("commentOnTicket", () => {
  const comment = () =>
    commentOnTicket(CONFIG, { number: 2, text: "Fixed.", key: "REQ-88" });

  it("comments once per key, even under a filing's key", async () => {
    await file();
    const link = `${LINK}/2#issuecomment-1`;

    expect(await comment()).toEqual({ number: 2, link, repeated: false });
    expect(await comment()).toEqual({ number: 2, link, repeated: true });
    expect(github.comments.map(({ body }) => body)).toEqual([
      signed("Fixed.", "REQ-88"),
    ]);
  });

  it("finds the comment when its reply was lost", async () => {
    github.next = "loses its reply";

    await expect(comment()).rejects.toThrow("Timed out");

    expect(await comment()).toMatchObject({ repeated: true });
    expect(github.comments).toHaveLength(1);
  });
});
