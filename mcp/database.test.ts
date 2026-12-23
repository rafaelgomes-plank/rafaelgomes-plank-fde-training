import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";

import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import postgres from "postgres";
import { expect, it, vi } from "vitest";

vi.mock("postgres", () => ({ default: vi.fn() }));
vi.mock("@/mcp/database", () => ({
  databaseServer: () => ({ connect: vi.fn() }),
}));

it("asks Postgres to stop a query after 30 seconds", async () => {
  vi.stubEnv("DATABASE_URL", "postgres://localhost/workbot");

  await import("./database");

  expect(postgres).toHaveBeenCalledWith("postgres://localhost/workbot", {
    connection: expect.objectContaining({ statement_timeout: 30_000 }),
  });
  vi.unstubAllEnvs();
});

it("exits within 5 seconds of stdin closing after a query", async () => {
  // PGlite behind the Postgres wire protocol stands in for a Postgres server.
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, port: 0, maxConnections: 10 });
  await socket.start();
  const child = spawn("node", ["--import", "tsx", "mcp/database.ts"], {
    env: {
      ...process.env,
      DATABASE_URL: `postgres://postgres@${socket.getServerConn()}/workbot`,
    },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const exit = once(child, "exit");
  try {
    const lines = createInterface({ input: child.stdout })[
      Symbol.asyncIterator
    ]();
    const request = async (id: number, method: string, params: object) => {
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`,
      );
      return JSON.parse((await lines.next()).value);
    };
    await request(1, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1.0.0" },
    });
    const { result } = await request(2, "tools/call", {
      name: "query",
      arguments: { sql: "SELECT 1 AS one" },
    });
    expect(JSON.parse(result.content[0].text).rows).toEqual([{ one: 1 }]);

    child.stdin.end();
    const tooSlow = new Promise((resolve) =>
      setTimeout(resolve, 5000, "still running"),
    );

    expect(await Promise.race([exit, tooSlow])).toEqual([0, null]);
  } finally {
    child.kill("SIGKILL");
    await socket.stop();
    await db.close();
  }
}, 30_000);
