import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { query } from "@/lib/db";
import { createRequest } from "@/lib/requests";
import { addFillerRequests, clearRequests } from "@/lib/test-db";
import { databaseServer } from "@/mcp/database";

const client = new Client({ name: "test", version: "1.0.0" });

beforeAll(async () => {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await databaseServer(query).connect(serverTransport);
  await client.connect(clientTransport);
});

beforeEach(clearRequests);

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const [content] = result.content as { text: string }[];
  return { isError: Boolean(result.isError), text: content.text };
}

async function callJson(name: string, args: Record<string, unknown> = {}) {
  const { isError, text } = await call(name, args);
  expect(isError, text).toBe(false);
  return JSON.parse(text);
}

async function countRequests() {
  const [{ count }] = await query<{ count: number }>(
    "SELECT count(*)::int AS count FROM requests",
  );
  return count;
}

describe("query", () => {
  it("counts requests per team", async () => {
    await createRequest({ title: "Laptop", details: "New laptop." });
    await createRequest({
      title: "Invoice",
      details: "Pay it.",
      team: "finance",
    });

    const result = await callJson("query", {
      sql: "SELECT team, count(*)::int AS count FROM requests GROUP BY team ORDER BY team;",
    });

    expect(result).toEqual({
      rows: [
        { team: "finance", count: 1 },
        { team: "support", count: 1 },
      ],
      truncated: false,
    });
  });

  it("returns at most 100 rows", async () => {
    await addFillerRequests(105);

    const result = await callJson("query", { sql: "SELECT id FROM requests" });

    expect(result.rows).toHaveLength(100);
    expect(result.truncated).toBe(true);
  });

  it.each([
    "INSERT INTO requests (title, details, team, priority, status, created_at, updated_at) VALUES ('x', 'x', 'support', 'normal', 'open', now(), now())",
    "DELETE FROM requests",
    "UPDATE requests SET title = 'changed'",
    "SELECT 1; DELETE FROM requests",
  ])("rejects %j", async (sql) => {
    await createRequest({ title: "Laptop", details: "New laptop." });

    expect(await call("query", { sql })).toEqual({
      isError: true,
      text: "Only one SELECT statement is allowed.",
    });
    expect(await countRequests()).toBe(1);
  });

  it("returns Postgres's error", async () => {
    const result = await call("query", { sql: "SELECT * FROM missing" });

    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/missing/);
  });
});

it("schema returns columns and constraints", async () => {
  const result = await callJson("schema");

  expect(result.columns).toContainEqual(
    expect.objectContaining({ table: "requests", column: "id" }),
  );
  expect(result.constraints).toContainEqual(
    expect.objectContaining({
      table: "requests",
      definition: "PRIMARY KEY (id)",
    }),
  );
});

describe("describe-table", () => {
  it("returns columns, row count and 5 sample rows", async () => {
    await addFillerRequests(7);

    const result = await callJson("describe-table", { table: "requests" });

    expect(result.columns).toHaveLength(9);
    expect(result.rowCount).toBe(7);
    expect(result.sampleRows).toHaveLength(5);
  });

  it("rejects an unknown table", async () => {
    expect(await call("describe-table", { table: "missing" })).toEqual({
      isError: true,
      text: "Unknown table: missing",
    });
  });
});

it("lists tables in the tables resource", async () => {
  const { contents } = await client.readResource({ uri: "db://tables" });
  const [content] = contents as { text: string }[];

  expect(JSON.parse(content.text)).toEqual([
    "cache_entries",
    "cache_reads",
    "chunks",
    "contacts",
    "conversation_summaries",
    "documents",
    "filings",
    "inbox",
    "investigations",
    "memories",
    "notes",
    "notifications",
    "prompts",
    "rate_limits",
    "recordings",
    "reports",
    "requests",
    "ticket_pulls",
    "ticket_syncs",
    "tickets",
    "traces",
  ]);
});
