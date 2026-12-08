"use server";

import { redirect } from "next/navigation";

import {
  groupIssuesByField,
  NEW_REQUEST_FIELDS,
  type NewRequestFormState,
} from "@/app/requests/new/form-state";
import {
  RequestStoreFullError,
  RequestValidationError,
} from "@/lib/request-errors";
import {
  REQUEST_PRIORITIES,
  REQUEST_TEAMS,
  RequestPriority,
} from "@/lib/request-schema";
import { createRequest } from "@/lib/requests";

type RawFormValues = Record<string, FormDataEntryValue | null>;

// Turns a failed request creation into messages for the form; rethrows anything else.
function toFormErrors(error: unknown): NewRequestFormState["errors"] {
  if (error instanceof RequestValidationError) {
    return groupIssuesByField(error.issues);
  }
  if (error instanceof RequestStoreFullError) {
    return {
      form: ["We can't take new requests right now. Try again later."],
    };
  }
  throw error;
}

function isOneOf<T extends string>(
  options: readonly T[],
  value: string,
): value is T {
  return (options as readonly string[]).includes(value);
}

// The selects can only show their own options, so values they can't show are
// replaced: an unknown team with "no team", any other priority with the default.
function toFormValues(raw: RawFormValues): NewRequestFormState["values"] {
  const values = Object.fromEntries(
    NEW_REQUEST_FIELDS.map((field) => [
      field,
      typeof raw[field] === "string" ? raw[field] : "",
    ]),
  ) as NewRequestFormState["values"];

  return {
    ...values,
    team: isOneOf(REQUEST_TEAMS, values.team) ? values.team : "",
    priority: isOneOf(REQUEST_PRIORITIES, values.priority)
      ? values.priority
      : RequestPriority.Normal,
  };
}

export async function submitNewRequest(
  previous: NewRequestFormState,
  formData: FormData,
): Promise<NewRequestFormState> {
  // TODO(auth): require a signed-in user here and record them on the request.
  // Server Actions are public endpoints: anyone can call this one until then.
  const raw: RawFormValues = Object.fromEntries(
    NEW_REQUEST_FIELDS.map((field) => [field, formData.get(field)]),
  );

  try {
    createRequest({
      title: raw.title ?? undefined,
      details: raw.details ?? undefined,
      // An empty select means "not provided", so the schema default applies.
      team: raw.team || undefined,
      priority: raw.priority || undefined,
    });
  } catch (error) {
    return {
      values: toFormValues(raw),
      errors: toFormErrors(error),
      attempt: previous.attempt + 1,
    };
  }

  redirect("/requests");
}
