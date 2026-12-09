import "server-only";

import { io } from "next/cache";
import { z } from "zod";

import { getDatabaseKind, query } from "@/lib/db";
import {
  RequestStoreFullError,
  RequestValidationError,
} from "@/lib/request-errors";
import type { RequestFilters } from "@/lib/request-filters";
import {
  newWorkRequestSchema,
  RequestStatus,
  workRequestChangesSchema,
  workRequestSchema,
  type WorkRequest,
  type WorkRequestChanges,
} from "@/lib/request-model";
import { toRequestValidationIssues } from "@/lib/validation";

// Caps the in-memory database until auth and rate limiting exist.
export const MAX_STORED_REQUESTS = 1000;

const COLUMNS =
  "id, title, details, team, priority, status, created_at, updated_at";

const NEWEST_FIRST = "ORDER BY created_at DESC, seq DESC";

// $1 is the team and $2 the status; null means All.
const MATCHES_FILTERS =
  "($1::text IS NULL OR team = $1) AND ($2::text IS NULL OR status = $2)";

type RequestRow = Record<string, unknown>;

function toIsoString(value: unknown) {
  return value instanceof Date ? value.toISOString() : value;
}

// A bad row fails here instead of reaching a page.
function toWorkRequest(row: RequestRow): WorkRequest {
  return workRequestSchema.parse({
    id: row.id,
    title: row.title,
    details: row.details,
    team: row.team,
    priority: row.priority,
    status: row.status,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  });
}

// Postgres rejects a non-uuid id instead of matching nothing.
function isRequestId(id: string) {
  return z.uuid().safeParse(id).success;
}

function filterParams({ team, status }: RequestFilters) {
  return [team ?? null, status ?? null];
}

export async function createRequest(input: unknown): Promise<WorkRequest> {
  const result = newWorkRequestSchema.safeParse(input);
  if (!result.success) {
    throw new RequestValidationError(toRequestValidationIssues(result.error));
  }
  const cap =
    (await getDatabaseKind()) === "pglite-memory" ? MAX_STORED_REQUESTS : null;

  const { title, details, team, priority } = result.data;
  // Checked in the insert itself, so two requests can't take the last place.
  const [row] = await query(
    `INSERT INTO requests (${COLUMNS})
     SELECT $1::uuid, $2, $3, $4, $5, $6, $7::timestamptz, $7::timestamptz
     WHERE $8::int IS NULL OR (SELECT count(*) FROM requests) < $8::int
     RETURNING ${COLUMNS}`,
    [
      crypto.randomUUID(),
      title,
      details,
      team,
      priority,
      RequestStatus.Open,
      new Date().toISOString(),
      cap,
    ],
  );
  if (!row) throw new RequestStoreFullError();
  return toWorkRequest(row);
}

export async function updateRequest(
  id: string,
  changes: WorkRequestChanges,
): Promise<WorkRequest | undefined> {
  const result = workRequestChangesSchema.safeParse(changes);
  if (!result.success) {
    throw new RequestValidationError(toRequestValidationIssues(result.error));
  }
  if (!isRequestId(id)) return undefined;

  // null means "not changed"; an unchanged request keeps updatedAt.
  const { title, details, team, priority, status } = result.data;
  const [updated] = await query(
    `UPDATE requests SET
       title = COALESCE($2, title),
       details = COALESCE($3, details),
       team = COALESCE($4, team),
       priority = COALESCE($5, priority),
       status = COALESCE($6, status),
       updated_at = $7::timestamptz
     WHERE id = $1::uuid AND (
       COALESCE($2, title) IS DISTINCT FROM title OR
       COALESCE($3, details) IS DISTINCT FROM details OR
       COALESCE($4, team) IS DISTINCT FROM team OR
       COALESCE($5, priority) IS DISTINCT FROM priority OR
       COALESCE($6, status) IS DISTINCT FROM status
     )
     RETURNING ${COLUMNS}`,
    [
      id,
      title ?? null,
      details ?? null,
      team ?? null,
      priority ?? null,
      status ?? null,
      new Date().toISOString(),
    ],
  );
  if (updated) return toWorkRequest(updated);
  return getRequest(id);
}

// PGlite can answer within the same task, so `io()` keeps reads out of the
// prerendered static shell.
export async function listRequests({
  limit,
  ...filters
}: { limit?: number } & RequestFilters = {}): Promise<WorkRequest[]> {
  await io();
  const rows = await query(
    `SELECT ${COLUMNS} FROM requests
     WHERE ${MATCHES_FILTERS}
     ${NEWEST_FIRST}
     LIMIT $3::int`,
    [...filterParams(filters), limit === undefined ? null : Math.max(limit, 0)],
  );
  return rows.map(toWorkRequest);
}

// The total counts every request. One statement, so it can't disagree with the list.
export async function listRequestsWithTotal(
  filters: RequestFilters = {},
): Promise<{ requests: WorkRequest[]; total: number }> {
  await io();
  // A single row of nulls when nothing matches. Sorted inside the join, where
  // the index serves the order; the one-row outer side keeps it.
  const rows = await query(
    `SELECT matching.*, totals.total
     FROM (SELECT count(*)::int AS total FROM requests) AS totals
     LEFT JOIN LATERAL (
       SELECT ${COLUMNS} FROM requests
       WHERE ${MATCHES_FILTERS}
       ${NEWEST_FIRST}
     ) AS matching ON true`,
    filterParams(filters),
  );
  return {
    requests: rows.filter((row) => row.id !== null).map(toWorkRequest),
    total: z.number().int().parse(rows[0]?.total),
  };
}

export async function getRequest(id: string): Promise<WorkRequest | undefined> {
  await io();
  if (!isRequestId(id)) return undefined;
  const [row] = await query(
    `SELECT ${COLUMNS} FROM requests WHERE id = $1::uuid`,
    [id],
  );
  return row && toWorkRequest(row);
}

export async function countRequestsByStatus(): Promise<
  Record<RequestStatus, number>
> {
  await io();
  const rows = await query(
    "SELECT status, count(*)::int AS count FROM requests GROUP BY status",
  );
  const counts = Object.fromEntries(
    Object.values(RequestStatus).map((status) => [status, 0]),
  ) as Record<RequestStatus, number>;
  for (const row of rows) {
    counts[z.enum(RequestStatus).parse(row.status)] = z
      .number()
      .int()
      .parse(row.count);
  }
  return counts;
}
