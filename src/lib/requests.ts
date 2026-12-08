import "server-only";

import { io } from "next/cache";

import {
  RequestStoreFullError,
  RequestValidationError,
} from "@/lib/request-errors";
import {
  matchesRequestFilters,
  type RequestFilters,
} from "@/lib/request-filters";
import {
  newWorkRequestSchema,
  RequestStatus,
  workRequestChangesSchema,
  type WorkRequest,
  type WorkRequestChanges,
} from "@/lib/request-schema";
import { toRequestValidationIssues } from "@/lib/validation";

// Database stand-in: survives `next dev` reloads, not restarts.
export const STORE_KEY = Symbol.for("workbot.requests");

// Bounds the stand-in store's memory, since anyone can submit requests until
// auth and rate limiting exist. Goes away with the database.
export const MAX_STORED_REQUESTS = 1000;

type RequestStoreGlobal = typeof globalThis & {
  [STORE_KEY]?: WorkRequest[];
};

function getStore(): WorkRequest[] {
  const store = globalThis as RequestStoreGlobal;
  return (store[STORE_KEY] ??= []);
}

export function createRequest(input: unknown): WorkRequest {
  const result = newWorkRequestSchema.safeParse(input);
  if (!result.success) {
    throw new RequestValidationError(toRequestValidationIssues(result.error));
  }
  if (getStore().length >= MAX_STORED_REQUESTS) {
    throw new RequestStoreFullError();
  }

  const now = new Date().toISOString();
  const request: WorkRequest = {
    ...result.data,
    id: crypto.randomUUID(),
    status: RequestStatus.Open,
    createdAt: now,
    updatedAt: now,
  };
  getStore().push(request);
  return { ...request };
}

// Applies the changed fields and returns a copy of the updated request, or
// undefined when no request has the id. Invalid changes throw and change nothing.
export function updateRequest(
  id: string,
  changes: WorkRequestChanges,
): WorkRequest | undefined {
  const result = workRequestChangesSchema.safeParse(changes);
  if (!result.success) {
    throw new RequestValidationError(toRequestValidationIssues(result.error));
  }
  const request = getStore().find((stored) => stored.id === id);
  if (!request) return undefined;

  // Only fields given a new value count: undefined means "not changed", so it
  // never overwrites a stored field, and an unchanged request keeps updatedAt.
  const changed = Object.fromEntries(
    Object.entries(result.data).filter(
      ([field, value]) =>
        value !== undefined && value !== request[field as keyof WorkRequest],
    ),
  );
  if (Object.keys(changed).length > 0) {
    Object.assign(request, changed, { updatedAt: new Date().toISOString() });
  }
  return { ...request };
}

// The store is read synchronously, so Next.js can't tell it's I/O: `io()` keeps
// every caller's reads out of the prerendered static shell. Not needed once the
// store is an async database.

// Newest first; with filters, only the matching ones; with a limit, only that
// many of the newest (matching) ones.
export async function listRequests({
  limit,
  ...filters
}: { limit?: number } & RequestFilters = {}): Promise<WorkRequest[]> {
  await io();
  const matching = getStore().filter((request) =>
    matchesRequestFilters(request, filters),
  );
  const start =
    limit === undefined ? 0 : Math.max(matching.length - Math.max(limit, 0), 0);
  return matching
    .slice(start)
    .map((request) => ({ ...request }))
    .reverse();
}

// The number of requests, whatever their team or status.
export async function countRequests(): Promise<number> {
  await io();
  return getStore().length;
}

// A copy of the request, or undefined when no request has the id.
export async function getRequest(id: string): Promise<WorkRequest | undefined> {
  await io();
  const request = getStore().find((stored) => stored.id === id);
  return request && { ...request };
}

// Every status is present, with 0 when no request has it.
export async function countRequestsByStatus(): Promise<
  Record<RequestStatus, number>
> {
  await io();
  const counts = Object.fromEntries(
    Object.values(RequestStatus).map((status) => [status, 0]),
  ) as Record<RequestStatus, number>;
  for (const request of getStore()) counts[request.status] += 1;
  return counts;
}
