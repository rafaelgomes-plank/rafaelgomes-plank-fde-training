import { query } from "@/lib/db";
import { forgetIndexSize } from "@/lib/knowledge";

export async function clearRequests() {
  await query("DELETE FROM requests");
}

// One statement, much faster than creating each request.
export async function addFillerRequests(count: number) {
  await query(
    `INSERT INTO requests
       (title, details, team, priority, status, created_at, updated_at)
     SELECT 'Filler request', 'Fills the database.',
       'support', 'normal', 'open', now(), now()
     FROM generate_series(1, $1::int)`,
    [count],
  );
}

export async function clearMemories() {
  await query("DELETE FROM memories");
}

export async function clearSummaries() {
  await query("DELETE FROM conversation_summaries");
}

export async function clearNotes() {
  await query("DELETE FROM notes");
}

export async function addFillerNotes(count: number) {
  await query(
    "INSERT INTO notes (content) SELECT 'Filler note' FROM generate_series(1, $1::int)",
    [count],
  );
}

export async function clearChunks() {
  await query("DELETE FROM chunks");
  forgetIndexSize();
}

export async function clearInbox() {
  await query("DELETE FROM inbox");
  await query("DELETE FROM notifications");
}

export async function clearTraces() {
  await query("DELETE FROM traces");
}

export async function clearPrompts() {
  await query("DELETE FROM prompts");
}

export async function clearRateLimits() {
  await query("DELETE FROM rate_limits");
}
