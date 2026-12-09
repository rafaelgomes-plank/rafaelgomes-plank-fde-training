import { query } from "@/lib/db";

export async function clearRequests() {
  await query("DELETE FROM requests");
}

// One statement, much faster than creating each request.
export async function addFillerRequests(count: number) {
  await query(
    `INSERT INTO requests
       (id, title, details, team, priority, status, created_at, updated_at)
     SELECT gen_random_uuid(), 'Filler request', 'Fills the database.',
       'support', 'normal', 'open', now(), now()
     FROM generate_series(1, $1::int)`,
    [count],
  );
}
