"use server";

import { redirect } from "next/navigation";

import {
  groupIssuesByField,
  NEW_REQUEST_FIELDS,
  type NewRequestFormState,
} from "@/app/requests/new/form-state";
import { track } from "@/lib/analytics";
import { fileFromUpload } from "@/lib/document-intake";
import {
  DOCUMENT_READ_FAILED,
  type DocumentState,
} from "@/lib/document-limits";
import {
  REQUEST_STORE_FULL_MESSAGE,
  RequestStoreFullError,
  RequestValidationError,
} from "@/lib/request-errors";
import {
  REQUEST_PRIORITIES,
  REQUEST_TEAMS,
  RequestPriority,
} from "@/lib/request-model";
import type { WorkRequest } from "@/lib/request-model";
import { createRequest } from "@/lib/requests";
import { withTrace } from "@/lib/tracing";
import { NO_SESSION, visitorId } from "@/lib/visitor";

type RawFormValues = Record<string, FormDataEntryValue | null>;

function toFormErrors(error: unknown): NewRequestFormState["errors"] {
  if (error instanceof RequestValidationError) {
    return groupIssuesByField(error.issues);
  }
  if (error instanceof RequestStoreFullError) {
    return { form: [REQUEST_STORE_FULL_MESSAGE] };
  }
  console.error(`Saving a request: ${(error as Error).message}`);
  return { form: ["We couldn't save your request. Try again."] };
}

function isOneOf<T extends string>(
  options: readonly T[],
  value: string,
): value is T {
  return (options as readonly string[]).includes(value);
}

// The selects can't show unknown values: they fall back to no team and the default priority.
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
  // TODO(auth): require a signed-in user and record them on the request.
  const raw: RawFormValues = Object.fromEntries(
    NEW_REQUEST_FIELDS.map((field) => [field, formData.get(field)]),
  );

  let request: WorkRequest;
  try {
    request = await createRequest({
      title: raw.title ?? undefined,
      details: raw.details ?? undefined,
      // An empty select gets the schema default.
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

  await track("request_submitted", {
    requestId: request.id,
    team: request.team,
    priority: request.priority,
    channel: "new_request_form",
  });
  redirect("/requests");
}

export async function submitDocument(
  _: DocumentState,
  formData: FormData,
): Promise<DocumentState> {
  // TODO(auth): require a signed-in user and record them on the request.
  const visitor = await visitorId();
  if (!visitor) return { problem: NO_SESSION };
  const file = formData.get("document");
  if (!(file instanceof File)) return { problem: DOCUMENT_READ_FAILED };

  const filed = await withTrace(
    { tenant: visitor, name: "submit-document" },
    () => fileFromUpload(file),
  );
  if (!("requestId" in filed)) return filed;
  redirect(`/requests/${filed.requestId}`);
}
