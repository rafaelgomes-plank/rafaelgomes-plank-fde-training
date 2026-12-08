import type { RequestValidationIssue } from "@/lib/validation";

export const NEW_REQUEST_FIELDS = [
  "title",
  "details",
  "team",
  "priority",
] as const;

export type NewRequestField = (typeof NEW_REQUEST_FIELDS)[number];

export type NewRequestFormState = {
  // What the user submitted, so the form can show it again.
  values: Record<NewRequestField, string>;
  // Messages per field; `form` holds any that belong to no field.
  errors: Partial<Record<NewRequestField | "form", string[]>>;
  // Changes on every rejected submission so the fields remount with `values`.
  attempt: number;
};

export function initialNewRequestFormState(
  defaults: Partial<Record<NewRequestField, string>> = {},
): NewRequestFormState {
  return {
    values: { title: "", details: "", team: "", priority: "", ...defaults },
    errors: {},
    attempt: 0,
  };
}

function isField(path: string): path is NewRequestField {
  return (NEW_REQUEST_FIELDS as readonly string[]).includes(path);
}

export function groupIssuesByField(
  issues: RequestValidationIssue[],
): NewRequestFormState["errors"] {
  const errors: NewRequestFormState["errors"] = {};
  for (const { path, message } of issues) {
    const field = path.split(".")[0];
    const key = isField(field) ? field : "form";
    (errors[key] ??= []).push(message);
  }
  return errors;
}
