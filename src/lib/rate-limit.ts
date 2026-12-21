import "server-only";

import { query } from "@/lib/db";

// `per` is in milliseconds.
type Limit = { limit: number; per: number };

const RECENT = `FROM unnest(rate_limits.hits) AS hit
  WHERE hit > now() - $3::float * interval '1 millisecond'`;

// Counts a call and answers true, or answers false when the key already made
// `limit` calls in the last `per`. One statement, so calls at once can't pass together.
// Answers true when the count can't be read: an outage never blocks the caller.
export async function allow(
  key: string,
  { limit, per }: Limit,
): Promise<boolean> {
  try {
    const rows = await query(
      `INSERT INTO rate_limits (key, hits) VALUES ($1, ARRAY[now()])
       ON CONFLICT (key) DO UPDATE
         SET hits = ARRAY(SELECT hit ${RECENT}) || now()
         WHERE (SELECT count(*) ${RECENT}) < $2::int
       RETURNING key`,
      [key, limit, per],
    );
    return rows.length > 0;
  } catch (error) {
    console.error(`Couldn't check a rate limit: ${(error as Error).message}`);
    return true;
  }
}
