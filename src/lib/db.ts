import "server-only";

import { constants } from "node:fs";
import { access, mkdir } from "node:fs/promises";
import { join } from "node:path";

import { io } from "next/cache";

import { getEnv } from "@/lib/env";
import { SCHEMA_STATEMENTS } from "@/lib/schema";

export type DatabaseKind = "postgres" | "pglite-disk" | "pglite-memory";

type Row = Record<string, unknown>;

type Database = {
  kind: DatabaseKind;
  query(text: string, params: readonly unknown[]): Promise<Row[]>;
  // Runs several statements in one round trip.
  exec(script: string): Promise<void>;
  close(): Promise<void>;
};

// On globalThis so `next dev` reloads don't open `.data/pg` twice.
const DATABASE_KEY = Symbol.for("workbot.database");

type DatabaseGlobal = typeof globalThis & {
  [DATABASE_KEY]?: Promise<Database>;
};

export const DATA_DIR = join(".data", "pg");

// Below the Health check button's 5s wait.
export const CONNECT_TIMEOUT_SECONDS = 3;

async function openPostgres(url: string): Promise<Database> {
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, {
    onnotice: () => {},
    connect_timeout: CONNECT_TIMEOUT_SECONDS,
  });
  return {
    kind: "postgres",
    // Values are still bound parameters; `unsafe` only means no tagged template.
    query: async (text, params) => [
      ...(await sql.unsafe<Row[]>(text, params as never[])),
    ],
    // Without parameters, postgres uses the simple protocol, which takes several statements.
    exec: async (script) => {
      await sql.unsafe(script);
    },
    close: () => sql.end(),
  };
}

async function openPGlite(dataDir: string | undefined): Promise<Database> {
  const [{ PGlite }, { vector }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("@electric-sql/pglite-pgvector"),
  ]);
  const db = await PGlite.create({ dataDir, extensions: { vector } });
  return {
    kind: dataDir ? "pglite-disk" : "pglite-memory",
    query: async (text, params) =>
      (await db.query<Row>(text, params as unknown[])).rows,
    exec: async (script) => {
      await db.exec(script);
    },
    close: () => db.close(),
  };
}

async function writableDataDir(): Promise<string | undefined> {
  const dir = join(process.cwd(), DATA_DIR);
  try {
    await mkdir(dir, { recursive: true });
    await access(dir, constants.W_OK);
    return dir;
  } catch (error) {
    console.warn(
      `Can't write ${dir}, so requests are kept in memory until the server restarts. Set DATABASE_URL to keep them.`,
      error,
    );
    return undefined;
  }
}

async function connect(): Promise<Database> {
  const url = getEnv().DATABASE_URL;
  if (!url) return openPGlite(await writableDataDir());
  if (url === "memory://") return openPGlite(undefined);
  if (/^postgres(ql)?:\/\//.test(url)) return openPostgres(url);
  // The URL isn't echoed: it may hold a password.
  throw new Error("DATABASE_URL must be a postgres:// URL or memory://");
}

async function openDatabase(): Promise<Database> {
  const db = await connect();
  try {
    await db.exec(SCHEMA_STATEMENTS.join(";\n"));
    return db;
  } catch (error) {
    await db.close().catch(() => {});
    throw error;
  }
}

function getDatabase(): Promise<Database> {
  const store = globalThis as DatabaseGlobal;
  if (store[DATABASE_KEY]) return store[DATABASE_KEY];

  const opening = openDatabase();
  store[DATABASE_KEY] = opening;
  // Forget a failed open so the next query retries it.
  opening.catch(() => {
    if (store[DATABASE_KEY] === opening) delete store[DATABASE_KEY];
  });
  return opening;
}

export async function query<T = Row>(
  text: string,
  params: readonly unknown[] = [],
): Promise<T[]> {
  // Makes a build wait for a request, so no page is prerendered from the database.
  await io();
  const db = await getDatabase();
  return (await db.query(text, params)) as T[];
}

export async function pingDatabase(): Promise<void> {
  await query("SELECT 1");
}

export async function getDatabaseKind(): Promise<DatabaseKind> {
  return (await getDatabase()).kind;
}

// The next query opens the database again, as after a restart.
export async function closeDatabase(): Promise<void> {
  const store = globalThis as DatabaseGlobal;
  const opening = store[DATABASE_KEY];
  delete store[DATABASE_KEY];
  const db = await opening?.catch(() => undefined);
  await db?.close();
}
