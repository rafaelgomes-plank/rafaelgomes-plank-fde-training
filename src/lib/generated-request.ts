import {
  CreateRequestResponseSchema,
  ErrorResponseSchema,
} from "@/app/api/requests/types";

import { newWorkRequestSchema, type WorkRequest } from "@/lib/request-model";
import {
  type RequestValidationIssue,
  toRequestValidationIssues,
} from "@/lib/validation";

const REQUEST_FIELDS = ["title", "details", "team", "priority"] as const;
const FAILED_MESSAGE = "The request wasn't created. Try again.";

// What one field of a generated form holds when the user submits it.
export type FormAnswer = {
  name: string;
  label: string;
  value: string | boolean;
  // What's wrong with the field itself, such as a required one left empty.
  error?: string;
};

// Messages by field name; `form` holds the ones that belong to no field.
export type FormErrors = { form: string[]; fields: Record<string, string[]> };

export type FiledRequest =
  // Null when the request was created but the reply can't be read.
  { ok: true; request: WorkRequest | null } | { ok: false; errors: FormErrors };

function isRequestField(name: string): boolean {
  return (REQUEST_FIELDS as readonly string[]).includes(name);
}

function answerLine({ label, value }: FormAnswer): string {
  if (typeof value === "boolean") return `${label}: ${value ? "Yes" : "No"}`;
  return value.trim() && `${label}: ${value.trim()}`;
}

// Builds a request from the form's fields alone, so it holds only what the
// user saw.
export function toRequestInput(answers: FormAnswer[]) {
  function read(field: (typeof REQUEST_FIELDS)[number]) {
    const value = answers.find(({ name }) => name === field)?.value;
    return String(value ?? "").trim() || undefined;
  }

  const details = read("details");
  const extra = answers
    .filter(({ name }) => !isRequestField(name))
    .map(answerLine)
    .filter(Boolean);

  return {
    title: read("title"),
    // Extra answers don't stand in for missing details.
    details: details && [details, ...extra].join("\n"),
    team: read("team"),
    priority: read("priority"),
  };
}

function toFormErrors(
  issues: RequestValidationIssue[],
  answers: FormAnswer[],
): FormErrors {
  const errors: FormErrors = { form: [], fields: {} };
  for (const { name, error } of answers) {
    if (error) errors.fields[name] = [error];
  }
  const fromFields = new Set(Object.keys(errors.fields));
  for (const { path, message } of issues) {
    if (fromFields.has(path)) continue;
    if (answers.some(({ name }) => name === path)) {
      (errors.fields[path] ??= []).push(message);
      continue;
    }
    errors.form.push(message);
  }
  return errors;
}

function failure(message: string): FiledRequest {
  return { ok: false, errors: { form: [message], fields: {} } };
}

async function post(
  input: Record<string, unknown>,
  answers: FormAnswer[],
): Promise<FiledRequest> {
  const response = await fetch("/api/requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, channel: "dashboards" }),
  });
  if (response.status === 201) {
    const created = CreateRequestResponseSchema.safeParse(
      await response.json().catch(() => null),
    );
    return { ok: true, request: created.data ?? null };
  }
  const body: unknown = await response.json();
  const { error, issues } = ErrorResponseSchema.parse(body);
  if (!issues?.length) return failure(error);
  return { ok: false, errors: toFormErrors(issues, answers) };
}

export async function fileRequest(
  answers: FormAnswer[],
): Promise<FiledRequest> {
  const result = newWorkRequestSchema.safeParse(toRequestInput(answers));
  const issues = result.success ? [] : toRequestValidationIssues(result.error);
  if (!result.success || answers.some(({ error }) => error)) {
    return { ok: false, errors: toFormErrors(issues, answers) };
  }
  try {
    return await post(result.data, answers);
  } catch {
    return failure(FAILED_MESSAGE);
  }
}
