import type { RequestValidationIssue } from "@/lib/validation";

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

// Shown to whoever submitted the request, in the form and in the API.
export const REQUEST_STORE_FULL_MESSAGE =
  "We can't take new requests right now. Try again later.";

export class RequestStoreFullError extends Error {
  constructor() {
    super("The request store is full");
    this.name = "RequestStoreFullError";
  }
}
