import "server-only";

import {
  RequestStoreFullError,
  RequestValidationError,
} from "@/lib/request-errors";
import {
  newWorkRequestSchema,
  RequestStatus,
  type WorkRequest,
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

// Newest first.
export function listRequests(): WorkRequest[] {
  return getStore()
    .map((request) => ({ ...request }))
    .reverse();
}
