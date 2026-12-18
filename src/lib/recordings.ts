import "server-only";

import { io } from "next/cache";
import { z } from "zod";

import { query } from "@/lib/db";
import { storable } from "@/lib/reports";
import type { Scene } from "@/lib/video";

const recordingSchema = z.object({
  id: z.uuid(),
  requestId: z.uuid(),
  name: z.string(),
  seconds: z.number(),
  scenes: z.array(z.object({ at: z.number(), text: z.string() })),
  summary: z.string(),
  createdAt: z.iso.datetime(),
});

export type Recording = z.infer<typeof recordingSchema>;

const COLUMNS = `id, request_id AS "requestId", name, seconds, scenes, summary,
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"`;

function isUuid(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

// A bad row is left out, so it can't take the whole request page down.
function parse(row: unknown): Recording | undefined {
  const parsed = recordingSchema.safeParse(row);
  if (parsed.success) return parsed.data;
  console.error(`A recording can't be read: ${z.prettifyError(parsed.error)}`);
  return undefined;
}

export async function saveRecording(
  requestId: string,
  {
    name,
    seconds,
    scenes,
    summary,
  }: { name: string; seconds: number; scenes: Scene[]; summary: string },
): Promise<Recording> {
  const stored = JSON.stringify(scenes, (_, value) =>
    typeof value === "string" ? storable(value) : value,
  );
  // Through text, since the two drivers encode a jsonb parameter differently.
  const [row] = await query(
    `INSERT INTO recordings (request_id, name, seconds, scenes, summary)
     VALUES ($1::uuid, $2, $3, $4::text::jsonb, $5)
     RETURNING ${COLUMNS}`,
    [requestId, storable(name), seconds, stored, storable(summary)],
  );
  return recordingSchema.parse(row);
}

// Newest first.
export async function listRecordings(requestId: string): Promise<Recording[]> {
  await io();
  // Postgres rejects a non-uuid id instead of matching nothing.
  if (!isUuid(requestId)) return [];
  const rows = await query(
    `SELECT ${COLUMNS} FROM recordings
     WHERE request_id = $1::uuid
     ORDER BY created_at DESC, seq DESC`,
    [requestId],
  );
  return rows.map(parse).filter((recording) => recording !== undefined);
}

export async function getRecording(id: string): Promise<Recording | undefined> {
  if (!isUuid(id)) return undefined;
  const [row] = await query(
    `SELECT ${COLUMNS} FROM recordings WHERE id = $1::uuid`,
    [id],
  );
  if (!row) return undefined;
  return parse(row);
}
