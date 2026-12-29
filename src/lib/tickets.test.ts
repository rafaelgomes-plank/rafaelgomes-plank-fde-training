import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { query } from "@/lib/db";
import { connectMcp } from "@/lib/mcp";
import {
  commentOnTicket,
  fileTicket,
  lastPull,
  listTickets,
  saveContacts,
  saveTickets,
  searchContacts,
  signed,
  syncTickets,
} from "@/lib/tickets";
import { type Contact, fromIssue } from "@/lib/unified";

const PAGE_SIZE = 2;

const github = vi.hoisted(() => ({
  issues: [] as {
    number: number;
    state: string;
    updated_at: string;
    body?: string;
  }[],
  comments: [] as { body: string; html_url: string }[],
  sinces: [] as (string | undefined)[],
  down: false,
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
      ...issue,
      title: `Ticket ${issue.number}`,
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
  server.registerTool("list_issues", { inputSchema }, (args) => {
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
  github.next = "works";
  await query("DELETE FROM tickets");
  await query("DELETE FROM ticket_pulls");
  await query("DELETE FROM filings");
});

describe("syncTickets", () => {
  it("stores every issue on the first pull, then only asks for the changed ones", async () => {
    expect(await syncTickets()).toBe(3);

    expect(github.sinces).toEqual([undefined, undefined]);
    expect((await listTickets())[0]).toEqual({
      id: "github#3",
      title: "Ticket 3",
      state: "open",
      assignee: "ana",
      team: null,
      labels: ["door"],
      link: "https://github.com/acme/desk/issues/3",
    });

    github.issues[0] = {
      number: 1,
      state: "CLOSED",
      updated_at: "2026-12-04T10:00:00Z",
    };
    await syncTickets();

    expect(github.sinces.at(-1)).toBe("2026-12-03T10:00:00Z");
    expect(await states()).toEqual([
      ["github#1", "closed"],
      ["github#3", "open"],
      ["github#2", "open"],
    ]);
  });

  it("records the time of a pull that finds nothing", async () => {
    github.issues = [];

    expect(await syncTickets()).toBe(0);

    expect(await lastPull()).toBeDefined();
  });

  it("keeps the copy and its time when a pull fails", async () => {
    await syncTickets();
    const pulledAt = await lastPull();
    github.issues = github.issues.map((issue) => ({
      ...issue,
      state: "CLOSED",
      updated_at: `2026-12-1${issue.number}T10:00:00Z`,
    }));
    github.down = true;

    await expect(syncTickets()).rejects.toThrow("GitHub is down");

    expect((await states()).map(([, state]) => state)).toEqual([
      "open",
      "open",
      "open",
    ]);
    expect(await lastPull()).toBe(pulledAt);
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
      },
    ]);
    expect(await searchContacts("ruiz other")).toEqual([]);
    expect(await query("SELECT raw FROM contacts")).toEqual([
      { raw: contact.raw },
    ]);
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
