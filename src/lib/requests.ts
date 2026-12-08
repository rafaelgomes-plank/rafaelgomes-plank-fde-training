import "server-only";

import {
  newWorkRequestSchema,
  RequestStatus,
  type WorkRequest,
} from "@/lib/request-schema";
import {
  toRequestValidationIssues,
  type RequestValidationIssue,
} from "@/lib/validation";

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
    throw new RequestValidationError(toRequestValidationIssues(result.error));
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
