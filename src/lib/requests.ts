import "server-only";

import {
  newWorkRequestSchema,
  RequestStatus,
  type WorkRequest,
} from "@/lib/request-schema";

export type RequestValidationIssue = { path: string; message: string };

export class RequestValidationError extends Error {
  readonly issues: RequestValidationIssue[];

  constructor(issues: RequestValidationIssue[]) {
    super(
      `Invalid request: ${issues.map((issue) => issue.path || "(root)").join(", ")}`,
    );
    this.name = "RequestValidationError";
    this.issues = issues;
  }
}

// Stand-in for a database until one is added. It lives on globalThis so module
// reloads in `next dev` keep it, but it is lost on restart and each server
// instance has its own.
const STORE_KEY = Symbol.for("workbot.requests");

type RequestStoreGlobal = typeof globalThis & {
  [STORE_KEY]?: WorkRequest[];
};

function getStore(): WorkRequest[] {
  const store = globalThis as RequestStoreGlobal;
  return (store[STORE_KEY] ??= []);
}

/**
 * Validates and stores a new request. Fields the caller can't set, such as
 * `status` and `id`, are dropped.
 * @throws {RequestValidationError} when the input fails the schema.
 */
export function createRequest(input: unknown): WorkRequest {
  const result = newWorkRequestSchema.safeParse(input);
  if (!result.success) {
    throw new RequestValidationError(
      result.error.issues.map((issue) => ({
        path: issue.path.map(String).join("."),
        message: issue.message,
      })),
    );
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
  return request;
}

/** Returns all requests, oldest first. */
export function listRequests(): WorkRequest[] {
  return [...getStore()];
}
