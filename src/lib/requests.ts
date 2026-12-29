import "server-only";

import { io } from "next/cache";
import { z } from "zod";

import { query } from "@/lib/db";
import {
  RequestStoreFullError,
  RequestValidationError,
} from "@/lib/request-errors";
import type { RequestFilters } from "@/lib/request-filters";
import {
  newWorkRequestSchema,
  REQUEST_PRIORITIES,
  REQUEST_TEAMS,
  type RequestPriority,
  RequestStatus,
  type RequestTeam,
  workRequestChangesSchema,
  workRequestSchema,
  type WorkRequest,
  type WorkRequestChanges,
} from "@/lib/request-model";
import { toRequestValidationIssues } from "@/lib/validation";

// Caps every database until sign-in and per-user limits exist.
export const MAX_STORED_REQUESTS = 1000;

// Selected in the shape of `workRequestSchema`, timestamps as ISO strings.
const COLUMNS = `id, title, details, team, priority, status,
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
  to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "updatedAt"`;

export { COLUMNS as REQUEST_COLUMNS };

const REQUESTS_PER_PAGE = 25;

const NEWEST_FIRST = "ORDER BY created_at DESC, seq DESC";

// $1 is the team and $2 the status; null means All.
const MATCHES_FILTERS =
  "($1::text IS NULL OR team = $1) AND ($2::text IS NULL OR status = $2)";

// A bad row fails here instead of reaching a page.
function toWorkRequest(row: unknown): WorkRequest {
  return workRequestSchema.parse(row);
}

// Postgres rejects a non-uuid id instead of matching nothing.
function isRequestId(id: string) {
  return z.uuid().safeParse(id).success;
}

function filterParams({ team, status }: RequestFilters) {
  return [team ?? null, status ?? null];
}

// The insert of a new request, as $1 to $7, which adds nothing once the store is full.
// Checked in the insert itself, so two requests can't take the last place.
export function insertRequest(input: unknown): {
  sql: string;
  params: unknown[];
} {
  const result = newWorkRequestSchema.safeParse(input);
  if (!result.success) {
    throw new RequestValidationError(toRequestValidationIssues(result.error));
  }
  const { title, details, team, priority } = result.data;
  return {
    sql: `INSERT INTO requests
       (title, details, team, priority, status, created_at, updated_at)
     SELECT $1, $2, $3, $4, $5, $6::timestamptz, $6::timestamptz
     WHERE (SELECT count(*) FROM requests) < $7::int`,
    params: [
      title,
      details,
      team,
      priority,
      RequestStatus.Open,
      new Date().toISOString(),
      MAX_STORED_REQUESTS,
    ],
  };
}

export async function createRequest(input: unknown): Promise<WorkRequest> {
  const { sql, params } = insertRequest(input);
  const [row] = await query(`${sql} RETURNING ${COLUMNS}`, params);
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

// One page of the matching requests; a page past the end gives the last one.
// The total counts every request. One statement, so it can't disagree with the list.
export async function listRequestsWithTotal(
  filters: RequestFilters = {},
  page = 1,
): Promise<{
  requests: WorkRequest[];
  total: number;
  page: number;
  pageCount: number;
}> {
  await io();
  // A single row of nulls when nothing matches. Sorted inside the join, where
  // the index serves the order; the one-row outer side keeps it.
  const rows = await query(
    `SELECT matching.*, totals.total, totals.page, totals.page_count AS "pageCount"
     FROM (
       SELECT total, page_count, LEAST($3::int, page_count) AS page
       FROM (
         SELECT count(*)::int AS total,
           GREATEST(ceil(
             count(*) FILTER (WHERE ${MATCHES_FILTERS}) / $4::numeric
           ), 1)::int AS page_count
         FROM requests
       ) AS counted
     ) AS totals
     LEFT JOIN LATERAL (
       SELECT ${COLUMNS} FROM requests
       WHERE ${MATCHES_FILTERS}
       ${NEWEST_FIRST}
       LIMIT $4::int OFFSET (totals.page - 1) * $4::int
     ) AS matching ON true`,
    [...filterParams(filters), page, REQUESTS_PER_PAGE],
  );
  const count = z.number().int();
  return {
    requests: rows.filter((row) => row.id !== null).map(toWorkRequest),
    total: count.parse(rows[0]?.total),
    page: count.parse(rows[0]?.page),
    pageCount: count.parse(rows[0]?.pageCount),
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

// Every value has a count, 0 when no row has it.
function toCounts<T extends string>(
  values: readonly T[],
  rows: Record<string, unknown>[],
  field: string,
): Record<T, number> {
  const counts = Object.fromEntries(
    values.map((value) => [value, 0]),
  ) as Record<T, number>;
  for (const row of rows) {
    counts[z.enum(values).parse(row[field])] = z
      .number()
      .int()
      .parse(row.count);
  }
  return counts;
}

export async function countRequestsByStatus(): Promise<
  Record<RequestStatus, number>
> {
  await io();
  const rows = await query(
    "SELECT status, count(*)::int AS count FROM requests GROUP BY status",
  );
  return toCounts(Object.values(RequestStatus), rows, "status");
}

const LATEST_REQUESTS = 10;

export type RequestSummary = {
  total: number;
  byStatus: Record<RequestStatus, number>;
  byTeam: Record<RequestTeam, number>;
  byPriority: Record<RequestPriority, number>;
  latest: WorkRequest[];
};

// One statement, so the counts and the list can't disagree.
export async function requestSummary(): Promise<RequestSummary> {
  await io();
  const [row] = await query<{
    counts: Record<string, unknown>[];
    latest: unknown[];
  }>(
    `WITH counts AS (
       SELECT status, team, priority, count(*)::int AS count
       FROM requests
       GROUP BY GROUPING SETS ((), (status), (team), (priority))
     ), latest AS (
       SELECT ${COLUMNS} FROM requests ${NEWEST_FIRST} LIMIT $1::int
     )
     SELECT
       (SELECT json_agg(counts) FROM counts) AS counts,
       (SELECT coalesce(json_agg(latest), '[]') FROM latest) AS latest`,
    [LATEST_REQUESTS],
  );
  // A grouped row has a value only in the column it counts.
  const grouped = (field: string) =>
    row.counts.filter((count) => count[field] !== null);
  const total = row.counts.find(
    ({ status, team, priority }) => !status && !team && !priority,
  );
  return {
    total: z.number().int().parse(total?.count),
    byStatus: toCounts(
      Object.values(RequestStatus),
      grouped("status"),
      "status",
    ),
    byTeam: toCounts(REQUEST_TEAMS, grouped("team"), "team"),
    byPriority: toCounts(REQUEST_PRIORITIES, grouped("priority"), "priority"),
    latest: row.latest.map(toWorkRequest),
  };
}

// Open requests created over this many days ago, oldest first.
export async function staleRequests(days: number): Promise<WorkRequest[]> {
  const rows = await query(
    `SELECT ${COLUMNS} FROM requests
     WHERE status = $1 AND created_at < now() - make_interval(days => $2::int)
     ORDER BY created_at, seq`,
    [RequestStatus.Open, days],
  );
  return rows.map(toWorkRequest);
}
