import {
  CreateRequestResponseSchema,
  ErrorResponseSchema,
} from "@/app/api/requests/types";
import { submitRequestParams } from "@/lib/catalog";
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
  { ok: true; request: WorkRequest } | { ok: false; errors: FormErrors };

type Answer = { label: string; value?: string | number | boolean | null };

function isRequestField(name: string): boolean {
  return (REQUEST_FIELDS as readonly string[]).includes(name);
}

function answerLine({ label, value }: Answer): string | null {
  if (typeof value === "boolean") return `${label}: ${value ? "Yes" : "No"}`;
  const text = String(value ?? "").trim();
  return text && `${label}: ${text}`;
}

// Builds a request from the page's params, and from the form's own fields for
// anything the params leave out, so no answer is lost.
export function toRequestInput(rawParams: unknown, answers: FormAnswer[]) {
  const params = submitRequestParams.parse(rawParams ?? {});

  function read(field: (typeof REQUEST_FIELDS)[number]) {
    const typed = answers.find(({ name }) => name === field)?.value;
    return params[field]?.trim() || String(typed ?? "").trim() || undefined;
  }

  const listed = new Set(params.answers.map(({ label }) => label));
  const extra: Answer[] = [
    ...params.answers,
    ...answers.filter(
      ({ name, label }) => !isRequestField(name) && !listed.has(label),
    ),
  ];
  const details = [read("details"), extra.map(answerLine).filter(Boolean)]
    .flat()
    .filter(Boolean)
    .join("\n");

  return {
    title: read("title"),
    details: details || undefined,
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
    body: JSON.stringify({ ...input, source: "dashboards" }),
  });
  const body: unknown = await response.json();
  if (response.ok) {
    return { ok: true, request: CreateRequestResponseSchema.parse(body) };
  }
  const { error, issues } = ErrorResponseSchema.parse(body);
  if (!issues?.length) return failure(error);
  return { ok: false, errors: toFormErrors(issues, answers) };
}

export async function fileRequest(
  params: unknown,
  answers: FormAnswer[],
): Promise<FiledRequest> {
  const result = newWorkRequestSchema.safeParse(
    toRequestInput(params, answers),
  );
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
