import type { z } from "zod";

export type RequestValidationIssue = { path: string; message: string };

export function toRequestValidationIssues(
  error: Pick<z.core.$ZodError, "issues">,
): RequestValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
  }));
}
