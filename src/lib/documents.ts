import "server-only";

import { io } from "next/cache";
import { z } from "zod";

import { query } from "@/lib/db";
import {
  schemas,
  type StoredDocument,
  storedDocumentSchema,
} from "@/lib/document-model";
import { storable } from "@/lib/reports";
import { RequestStoreFullError } from "@/lib/request-errors";
import {
  type NewWorkRequest,
  type WorkRequest,
  workRequestSchema,
} from "@/lib/request-model";
import { insertRequest, REQUEST_COLUMNS } from "@/lib/requests";
import type { Change } from "@/lib/rules";

const COLUMNS = `id, request_id AS "requestId", name, kind, record, confidence, review,
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"`;

export const newDocumentSchema = storedDocumentSchema
  .pick({
    name: true,
    kind: true,
    record: true,
    confidence: true,
    review: true,
  })
  .extend({ changes: z.array(z.custom<Change>()).default([]) });

export type NewDocument = z.input<typeof newDocumentSchema>;

export type FiledDocument = {
  request: WorkRequest;
  document: StoredDocument;
};

// Through text, since the two drivers encode a jsonb parameter differently.
export function json(value: unknown): string {
  return JSON.stringify(value, (_, inner) =>
    typeof inner === "string" ? storable(inner) : inner,
  );
}

// jsonb keeps keys in its own order, so a record is put back in its schema's,
// with any key the schema doesn't name after the rest.
function inSchemaOrder(value: unknown, schema: z.ZodType): unknown {
  if (value === null || typeof value !== "object") return value;
  if (schema instanceof z.ZodNullable) {
    return inSchemaOrder(value, schema.unwrap() as z.ZodType);
  }
  if (Array.isArray(value)) {
    if (!(schema instanceof z.ZodArray)) return value;
    return value.map((item) =>
      inSchemaOrder(item, schema.element as z.ZodType),
    );
  }
  if (!(schema instanceof z.ZodObject)) return value;
  const shape = schema.shape as Record<string, z.ZodType>;
  const record = value as Record<string, unknown>;
  const named = Object.keys(shape).filter((key) => Object.hasOwn(record, key));
  const others = Object.keys(record).filter(
    (key) => !Object.hasOwn(shape, key),
  );
  return Object.fromEntries([
    ...named.map((key) => [key, inSchemaOrder(record[key], shape[key])]),
    ...others.map((key) => [key, record[key]]),
  ]);
}

function toDocument(row: unknown): StoredDocument {
  const document = storedDocumentSchema.parse(row);
  const record = inSchemaOrder(document.record, schemas[document.kind]);
  return { ...document, record: record as StoredDocument["record"] };
}

// One statement saves both rows, so a request never lacks its document, and a
// full store saves neither.
export async function fileDocument(
  request: NewWorkRequest,
  document: NewDocument,
): Promise<FiledDocument> {
  // Both are checked before the insert, so the rows it returns parse.
  const insert = insertRequest(request);
  const { name, kind, record, confidence, review, changes } =
    newDocumentSchema.parse(document);
  const [row] = await query(
    `WITH request AS (
       ${insert.sql}
       RETURNING ${REQUEST_COLUMNS}
     ), document AS (
       INSERT INTO documents
         (request_id, name, kind, record, confidence, review, changes, created_at)
       SELECT id::uuid, $8, $9, $10::text::jsonb, $11::text::jsonb,
         $12::text::jsonb, $13::text::jsonb, $6::timestamptz
       FROM request
       RETURNING ${COLUMNS}
     )
     SELECT row_to_json(request) AS request, row_to_json(document) AS document
     FROM request, document`,
    [
      ...insert.params,
      storable(name),
      kind,
      json(record),
      json(confidence),
      json(review),
      json(changes),
    ],
  );
  if (!row) throw new RequestStoreFullError();
  return {
    request: workRequestSchema.parse(row.request),
    document: toDocument(row.document),
  };
}

// Saves a request's document unless it has one, so a retry returns the first.
export async function attachDocument(
  requestId: string,
  document: NewDocument,
): Promise<StoredDocument> {
  const { name, kind, record, confidence, review, changes } =
    newDocumentSchema.parse(document);
  const [row] = await query(
    `WITH existing AS (
       SELECT ${COLUMNS} FROM documents WHERE request_id = $1::uuid
       ORDER BY created_at, seq LIMIT 1
     ), added AS (
       INSERT INTO documents (request_id, name, kind, record, confidence, review, changes)
       SELECT $1::uuid, $2, $3, $4::text::jsonb, $5::text::jsonb, $6::text::jsonb,
         $7::text::jsonb
       WHERE NOT EXISTS (SELECT 1 FROM existing)
       RETURNING ${COLUMNS}
     )
     SELECT row_to_json(document) AS document FROM (
       SELECT * FROM existing UNION ALL SELECT * FROM added
     ) document`,
    [
      requestId,
      storable(name),
      kind,
      json(record),
      json(confidence),
      json(review),
      json(changes),
    ],
  );
  return toDocument(row.document);
}

// A bad row is left out, so it can't take the whole request page down.
function parse(row: unknown): StoredDocument | undefined {
  try {
    return toDocument(row);
  } catch (error) {
    const reason =
      error instanceof z.ZodError ? z.prettifyError(error) : String(error);
    console.error(`A document can't be read: ${reason}`);
    return undefined;
  }
}

// Newest first.
export async function listDocuments(
  requestId: string,
): Promise<StoredDocument[]> {
  await io();
  // Postgres rejects a non-uuid id instead of matching nothing.
  if (!z.uuid().safeParse(requestId).success) return [];
  const rows = await query(
    `SELECT ${COLUMNS} FROM documents
     WHERE request_id = $1::uuid
     ORDER BY created_at DESC, seq DESC`,
    [requestId],
  );
  return rows.map(parse).filter((document) => document !== undefined);
}
