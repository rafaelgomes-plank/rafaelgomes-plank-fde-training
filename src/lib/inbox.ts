import "server-only";

import { z } from "zod";

import { query } from "@/lib/db";
import {
  type DocumentType,
  DOCUMENT_TYPES,
  fileProblem,
} from "@/lib/document-limits";
import { KINDS } from "@/lib/document-model";
import { storable } from "@/lib/reports";
import { RequestStoreFullError } from "@/lib/request-errors";
import {
  type NewWorkRequest,
  type WorkRequest,
  workRequestSchema,
} from "@/lib/request-model";
import { getRequest, insertRequest, REQUEST_COLUMNS } from "@/lib/requests";

export const INBOX_STATUSES = [
  "received",
  "extracted",
  "awaiting_review",
  "stored",
  "rejected",
  "expired",
  "failed",
] as const;

export type InboxStatus = (typeof INBOX_STATUSES)[number];

// A document in one of these is done, so its bytes are cleared.
export const END_STATUSES: readonly InboxStatus[] = [
  "stored",
  "rejected",
  "expired",
  "failed",
];

const MAX_NAME = 200;
const MAX_ERROR = 2000;

const COLUMNS = `id, name, media_type AS "mediaType", status, kind, record, confidence,
  review, error, request_id AS "requestId",
  to_char(received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "receivedAt",
  to_char(waiting_since AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "waitingSince"`;

export const inboxItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  mediaType: z.enum(DOCUMENT_TYPES),
  status: z.enum(INBOX_STATUSES),
  kind: z.enum(KINDS).nullable(),
  record: z.record(z.string(), z.unknown()).nullable(),
  confidence: z.record(z.string(), z.number()).nullable(),
  review: z.array(z.string()).nullable(),
  error: z.string().nullable(),
  requestId: z.uuid().nullable(),
  receivedAt: z.iso.datetime(),
  waitingSince: z.iso.datetime().nullable(),
});

export type InboxItem = z.infer<typeof inboxItemSchema>;

export type InboxChanges = Partial<
  Pick<
    InboxItem,
    "status" | "kind" | "record" | "confidence" | "review" | "error"
  >
>;

export class InboxInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InboxInputError";
  }
}

export class InboxItemMissingError extends Error {
  constructor(id: string) {
    super(`Inbox item ${id} is not there, or its file was already cleared`);
    this.name = "InboxItemMissingError";
  }
}

// Postgres rejects a non-uuid id instead of matching nothing.
function isId(id: string) {
  return z.uuid().safeParse(id).success;
}

// Through text, since the two drivers encode a jsonb parameter differently.
function json(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value, (_, inner) =>
    typeof inner === "string" ? storable(inner) : inner,
  );
}

// A view over the driver's buffer, so a document's bytes aren't copied.
function bytes(value: unknown): Uint8Array {
  const { buffer, byteOffset, byteLength } = value as Uint8Array;
  return new Uint8Array(buffer, byteOffset, byteLength);
}

export async function receive(file: {
  data: Uint8Array;
  name: string;
  mediaType: string;
}): Promise<InboxItem> {
  const problem = fileProblem({
    type: file.mediaType,
    size: file.data.byteLength,
  });
  if (problem) throw new InboxInputError(problem);
  const name = Array.from(storable(file.name)).slice(0, MAX_NAME).join("");
  const [row] = await query(
    `INSERT INTO inbox (name, media_type, data, status)
     VALUES ($1, $2, $3, 'received')
     RETURNING ${COLUMNS}`,
    [name, file.mediaType, Buffer.from(file.data)],
  );
  return inboxItemSchema.parse(row);
}

// The document's bytes, or undefined once the row is gone or done.
export async function fileOf(
  id: string,
): Promise<
  { data: Uint8Array; name: string; mediaType: DocumentType } | undefined
> {
  if (!isId(id)) return undefined;
  const [row] = await query(
    `SELECT data, name, media_type AS "mediaType" FROM inbox
     WHERE id = $1::uuid AND data IS NOT NULL`,
    [id],
  );
  if (!row) return undefined;
  return {
    data: bytes(row.data),
    name: String(row.name),
    mediaType: row.mediaType as DocumentType,
  };
}

export async function getItem(id: string): Promise<InboxItem | undefined> {
  if (!isId(id)) return undefined;
  const [row] = await query(
    `SELECT ${COLUMNS} FROM inbox WHERE id = $1::uuid`,
    [id],
  );
  return row ? inboxItemSchema.parse(row) : undefined;
}

// A change to an end status clears the bytes, and to awaiting_review starts the wait.
export async function updateItem(
  id: string,
  changes: InboxChanges,
): Promise<InboxItem> {
  const item = isId(id)
    ? await query(
        `UPDATE inbox SET
           status = coalesce($2, status),
           kind = coalesce($3, kind),
           record = coalesce($4::text::jsonb, record),
           confidence = coalesce($5::text::jsonb, confidence),
           review = coalesce($6::text::jsonb, review),
           error = coalesce($7, error),
           data = CASE WHEN $2 = ANY($8::text[]) THEN NULL ELSE data END,
           waiting_since = CASE WHEN $2 = 'awaiting_review' THEN now()
             ELSE waiting_since END,
           updated_at = now()
         WHERE id = $1::uuid
         RETURNING ${COLUMNS}`,
        [
          id,
          changes.status ?? null,
          changes.kind ?? null,
          json(changes.record),
          json(changes.confidence),
          json(changes.review),
          changes.error === undefined || changes.error === null
            ? null
            : storable(changes.error).slice(0, MAX_ERROR),
          END_STATUSES,
        ],
      )
    : [];
  if (!item[0]) throw new InboxItemMissingError(id);
  return inboxItemSchema.parse(item[0]);
}

// Leaves a document that already ended as it is, so a filed one never shows Failed.
export async function failItem(id: string, error: string): Promise<void> {
  if (!isId(id)) return;
  await query(
    `UPDATE inbox SET status = 'failed', error = $2, data = NULL, updated_at = now()
     WHERE id = $1::uuid AND NOT (status = ANY($3::text[]))`,
    [id, storable(error).slice(0, MAX_ERROR), END_STATUSES],
  );
}

// Creates the request and links it to the row in one statement, only when the
// row has none yet, so a retried step returns the same request.
export async function fileRequest(
  id: string,
  request: NewWorkRequest,
): Promise<WorkRequest> {
  if (!isId(id)) throw new InboxItemMissingError(id);
  const insert = insertRequest(request);
  const [row] = await query(
    `WITH item AS (
       SELECT request_id FROM inbox WHERE id = $8::uuid
     ), created AS (
       ${insert.sql}
         AND EXISTS (SELECT 1 FROM item WHERE request_id IS NULL)
       RETURNING ${REQUEST_COLUMNS}
     ), linked AS (
       UPDATE inbox SET request_id = created.id::uuid, updated_at = now()
       FROM created
       WHERE inbox.id = $8::uuid AND inbox.request_id IS NULL
       RETURNING inbox.id
     )
     SELECT (SELECT row_to_json(created) FROM created) AS created,
       (SELECT request_id FROM item) AS existing,
       EXISTS (SELECT 1 FROM item) AS found`,
    [...insert.params, id],
  );
  if (!row?.found) throw new InboxItemMissingError(id);
  if (row.created) return workRequestSchema.parse(row.created);
  if (!row.existing) throw new RequestStoreFullError();
  const existing = await getRequest(String(row.existing));
  if (!existing) throw new InboxItemMissingError(id);
  return existing;
}

// Newest first.
export async function listInbox(): Promise<InboxItem[]> {
  const rows = await query(
    `SELECT ${COLUMNS} FROM inbox ORDER BY received_at DESC, seq DESC`,
    [],
  );
  return rows.map((row) => inboxItemSchema.parse(row));
}

// Undoes an upload whose workflow couldn't be started.
export async function discard(ids: string[]): Promise<void> {
  const valid = ids.filter(isId);
  if (valid.length === 0) return;
  await query(`DELETE FROM inbox WHERE id = ANY($1::uuid[])`, [valid]);
}

// Documents waiting for a review for over this many hours, oldest first.
export async function waitingSince(hours: number): Promise<InboxItem[]> {
  const rows = await query(
    `SELECT ${COLUMNS} FROM inbox
     WHERE status = 'awaiting_review'
       AND waiting_since < now() - make_interval(hours => $1::int)
     ORDER BY waiting_since, seq`,
    [hours],
  );
  return rows.map((row) => inboxItemSchema.parse(row));
}
