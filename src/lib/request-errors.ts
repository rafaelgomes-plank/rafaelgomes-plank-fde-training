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

export class RequestStoreFullError extends Error {
  constructor() {
    super("The request store is full");
    this.name = "RequestStoreFullError";
  }
}
