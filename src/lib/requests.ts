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

// Database stand-in: survives `next dev` reloads, not restarts.
export const STORE_KEY = Symbol.for("workbot.requests");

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
  return { ...request };
}

export function listRequests(): WorkRequest[] {
  return getStore().map((request) => ({ ...request }));
}
