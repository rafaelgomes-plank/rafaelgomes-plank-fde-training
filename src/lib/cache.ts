import "server-only";

import { createHash } from "node:crypto";

import { after } from "next/server";

import { query } from "@/lib/db";
import { json } from "@/lib/documents";
import { traceContext } from "@/lib/tracing";

type Entry<T> = { value: T; fetchedAt: Date };

function inBackground(work: () => Promise<void>) {
  try {
    after(work);
  } catch {
    // The terminal and the workflows run outside a Next.js request.
    void work();
  }
}

// A value past its age is still returned, while a new one is fetched for the next read.
export async function cached<T>(
  key: string,
  maxAgeMs: number,
  fetch: (signal?: AbortSignal) => Promise<T>,
  signal?: AbortSignal,
): Promise<Entry<T>> {
  const tenant = traceContext()?.tenant;
  if (!tenant) return { value: await fetch(signal), fetchedAt: new Date() };

  // Postgres can't index a key as long as some signed URLs.
  const hash = createHash("sha256").update(key).digest("hex");
  const replace = async (signal?: AbortSignal) => {
    const entry = { value: await fetch(signal), fetchedAt: new Date() };
    await query(
      `INSERT INTO cache_entries (tenant, key, value, fetched_at)
       VALUES ($1, $2, $3::text::jsonb, $4::timestamptz)
       ON CONFLICT (tenant, key) DO UPDATE SET
         value = excluded.value, fetched_at = excluded.fetched_at`,
      [tenant, hash, json(entry.value), entry.fetchedAt.toISOString()],
    );
    return entry;
  };

  const [read] = await query<{ outcome: string; value: T; at: number }>(
    `WITH entry AS (
       SELECT value, fetched_at, extract(epoch FROM now() - fetched_at)::float8 AS age
       FROM cache_entries WHERE tenant = $1 AND key = $2
     ), logged AS (
       INSERT INTO cache_reads (outcome, age)
       SELECT CASE WHEN age IS NULL THEN 'miss' WHEN age < $3::float8 THEN 'hit' ELSE 'stale' END, age
       FROM (SELECT) AS one LEFT JOIN entry ON true
       RETURNING outcome
     )
     SELECT outcome, value, (extract(epoch FROM fetched_at) * 1000)::float8 AS at
     FROM logged LEFT JOIN entry ON true`,
    [tenant, hash, maxAgeMs / 1000],
  );
  if (read.outcome === "miss") return replace(signal);
  if (read.outcome === "stale") {
    inBackground(async () => {
      // A failure keeps the old value. Without the signal, which ends with the turn.
      await replace().catch((error: Error) =>
        console.error(`Couldn't refresh a cached value: ${error.message}`),
      );
    });
  }
  return { value: read.value, fetchedAt: new Date(read.at) };
}

export type CacheStats = {
  reads: number;
  hits: number;
  // In seconds, of the values served from the cache.
  age: number | null;
};

export async function cacheStats(): Promise<CacheStats> {
  const [stats] = await query<CacheStats>(
    `SELECT count(*)::int AS reads, count(*) FILTER (WHERE outcome = 'hit')::int AS hits,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY age) AS age
     FROM cache_reads WHERE at > now() - interval '1 day'`,
  );
  return stats;
}
