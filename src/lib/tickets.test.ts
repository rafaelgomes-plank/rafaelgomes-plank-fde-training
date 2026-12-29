import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { query } from "@/lib/db";
import { connectMcp } from "@/lib/mcp";
import { lastPull, listTickets, syncTickets } from "@/lib/tickets";

const PAGE_SIZE = 2;

const github = vi.hoisted(() => ({
  issues: [] as { number: number; state: string; updated_at: string }[],
  sinces: [] as (string | undefined)[],
  down: false,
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
  github.sinces = [];
  github.down = false;
  await query("DELETE FROM tickets");
  await query("DELETE FROM ticket_pulls");
});

describe("syncTickets", () => {
  it("stores every issue on the first pull, then only asks for the changed ones", async () => {
    expect(await syncTickets()).toBe(3);

    expect(github.sinces).toEqual([undefined, undefined]);
    expect((await listTickets())[0]).toEqual({
      id: "acme/desk#3",
      title: "Ticket 3",
      state: "open",
      assignee: "ana",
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
      ["acme/desk#1", "closed"],
      ["acme/desk#3", "open"],
      ["acme/desk#2", "open"],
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
