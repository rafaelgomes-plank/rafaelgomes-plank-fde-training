import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  closeDatabase,
  CONNECT_TIMEOUT_SECONDS,
  DATA_DIR,
  getDatabaseKind,
  query,
} from "@/lib/db";

vi.setConfig({ testTimeout: 30_000 });

let workDir: string;

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), "workbot-db-"));
  vi.spyOn(process, "cwd").mockReturnValue(workDir);
  await closeDatabase();
});

afterEach(async () => {
  await closeDatabase();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(workDir, { recursive: true, force: true });
});

async function insertRequest(title: string) {
  await query(
    `INSERT INTO requests
       (title, details, team, priority, status, created_at, updated_at)
     VALUES ($1, 'Details', 'support', 'normal', 'open', now(), now())`,
    [title],
  );
}

async function titles() {
  const rows = await query<{ title: string }>("SELECT title FROM requests");
  return rows.map((row) => row.title);
}

describe("query", () => {
  it("uses the Postgres server at a postgres:// DATABASE_URL", async () => {
    // PGlite behind the Postgres wire protocol stands in for a Postgres server.
    const server = await PGlite.create({ extensions: { vector } });
    const socket = new PGLiteSocketServer({
      db: server,
      port: 0,
      maxConnections: 10,
    });
    await socket.start();
    try {
      vi.stubEnv(
        "DATABASE_URL",
        `postgres://postgres@${socket.getServerConn()}/workbot`,
      );

      await insertRequest("In Postgres");

      expect(await getDatabaseKind()).toBe("postgres");
      expect((await server.query("SELECT title FROM requests")).rows).toEqual([
        { title: "In Postgres" },
      ]);
      expect(existsSync(join(workDir, DATA_DIR))).toBe(false);
    } finally {
      await closeDatabase();
      await socket.stop();
      await server.close();
    }
  });

  it("gives up on a Postgres server that never answers after the connect timeout", async () => {
    // Accepts connections and never replies.
    const silent = createServer(() => {});
    await new Promise<void>((resolve) =>
      silent.listen(0, "127.0.0.1", resolve),
    );
    const address = silent.address();
    if (address === null || typeof address === "string") throw new Error();
    try {
      vi.stubEnv(
        "DATABASE_URL",
        `postgres://postgres@127.0.0.1:${address.port}/workbot`,
      );
      const started = Date.now();

      await expect(query("SELECT 1")).rejects.toMatchObject({
        code: "CONNECT_TIMEOUT",
      });
      expect(Date.now() - started).toBeLessThan(
        (CONNECT_TIMEOUT_SECONDS + 2) * 1000,
      );
    } finally {
      await closeDatabase();
      silent.close();
    }
  });

  it("stores data in .data/pg without a DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");

    await insertRequest("On disk");

    expect(await getDatabaseKind()).toBe("pglite-disk");
    await closeDatabase();
    const onDisk = await PGlite.create(join(workDir, ".data", "pg"));
    try {
      expect((await onDisk.query("SELECT title FROM requests")).rows).toEqual([
        { title: "On disk" },
      ]);
    } finally {
      await onDisk.close();
    }
  });

  it("keeps data in .data/pg after the database is reopened", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await insertRequest("Before the restart");

    await closeDatabase();

    expect(await titles()).toEqual(["Before the restart"]);
  });

  it("brings a database created by an earlier schema up to date", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await mkdir(join(workDir, DATA_DIR), { recursive: true });
    const earlier = await PGlite.create(join(workDir, DATA_DIR));
    await earlier.query(`CREATE TABLE requests (
      id uuid PRIMARY KEY,
      seq bigint GENERATED ALWAYS AS IDENTITY,
      title text NOT NULL,
      details text NOT NULL,
      team text NOT NULL,
      priority text NOT NULL,
      status text NOT NULL,
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL
    )`);
    await earlier.close();

    await insertRequest("Without an id");

    const [row] = await query<{ id: string }>("SELECT id FROM requests");
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("gives an earlier database's tickets their new ids once", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await mkdir(join(workDir, DATA_DIR), { recursive: true });
    const earlier = await PGlite.create(join(workDir, DATA_DIR));
    await earlier.exec(`CREATE TABLE tickets (
      id text PRIMARY KEY,
      source text NOT NULL,
      number integer NOT NULL,
      title text NOT NULL,
      body text NOT NULL,
      state text NOT NULL,
      assignee text,
      labels jsonb NOT NULL,
      link text NOT NULL,
      updated_at timestamptz NOT NULL
    );
    INSERT INTO tickets (id, source, number, title, body, state, labels, link, updated_at) VALUES
      ('acme/desk#7', 'github', 7, 'Newer', '', 'open', '[]', '', '2026-12-02'),
      ('acme/old#7', 'github', 7, 'Older', '', 'open', '[]', '', '2026-12-01'),
      ('acme/desk#8', 'github', 8, 'Alone', '', 'open', '[]', '', '2026-12-01')`);
    await earlier.close();
    const tickets = () => query("SELECT id, title FROM tickets ORDER BY id");
    const migrated = [
      { id: "github#7", title: "Newer" },
      { id: "github#8", title: "Alone" },
    ];

    expect(await tickets()).toEqual(migrated);
    await closeDatabase();
    expect(await tickets()).toEqual(migrated);
  });

  it("falls back to memory when the disk can't be written, as on Vercel", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const file = join(workDir, "read-only");
    await writeFile(file, "");
    vi.mocked(process.cwd).mockReturnValue(join(file, "app"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await insertRequest("In memory");

    expect(await getDatabaseKind()).toBe("pglite-memory");
    expect(warn).toHaveBeenCalledOnce();
    expect(await titles()).toEqual(["In memory"]);
    await closeDatabase();
    expect(await titles()).toEqual([]);
  });

  it("rejects a DATABASE_URL that is neither postgres:// nor memory://", async () => {
    vi.stubEnv("DATABASE_URL", "mysql://user:secret@localhost/workbot");

    await expect(query("SELECT 1")).rejects.toThrow(
      "DATABASE_URL must be a postgres:// URL or memory://",
    );
  });
});
