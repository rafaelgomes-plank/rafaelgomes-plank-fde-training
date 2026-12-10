import "server-only";

import { query } from "@/lib/db";

// Caps every database until sign-in and per-user limits exist.
export const MAX_STORED_NOTES = 1000;

export type Note = { id: string; content: string; createdAt: string };

// Undefined when the notes table is full.
export async function saveNote(content: string): Promise<string | undefined> {
  // Checked in the insert itself, so two notes can't take the last place.
  const [row] = await query<{ id: string }>(
    `INSERT INTO notes (content)
     SELECT $1
     WHERE (SELECT count(*) FROM notes) < $2::int
     RETURNING id`,
    [content, MAX_STORED_NOTES],
  );
  return row?.id;
}

export async function listNotes(): Promise<Note[]> {
  return query<Note>(
    `SELECT id, content,
       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"
     FROM notes ORDER BY created_at DESC`,
  );
}
