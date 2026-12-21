"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { track } from "@/lib/analytics";
import {
  answerAbout,
  attachAndSave,
  type AttachState,
  type QuestionState,
} from "@/lib/recording-attachment";
import {
  investigateAndSave,
  type InvestigationState,
} from "@/lib/request-investigation";
import { RequestStatus } from "@/lib/request-model";
import { updateRequest } from "@/lib/requests";
import { withTrace } from "@/lib/tracing";
import { UNREADABLE } from "@/lib/video";
import { NO_SESSION, visitorId } from "@/lib/visitor";

const statusChangeSchema = z.object({
  id: z.uuid(),
  status: z.enum(RequestStatus),
});

export async function changeRequestStatus(formData: FormData): Promise<void> {
  // TODO(auth): require a signed-in user who may change this request.
  const result = statusChangeSchema.safeParse({
    id: formData.get("id"),
    status: formData.get("status"),
  });
  if (!result.success) return;

  const { id, status } = result.data;
  const updated = await updateRequest(id, { status });
  if (!updated) return;

  await track("request_status_changed", {
    requestId: updated.id,
    team: updated.team,
    toStatus: updated.status,
  });
  refresh();
}

export async function investigateRequest(
  _: InvestigationState,
  formData: FormData,
): Promise<InvestigationState> {
  // TODO(auth): require a signed-in user who may investigate this request.
  const visitor = await visitorId();
  if (!visitor) return { problem: NO_SESSION };
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return {};

  const state = await withTrace({ tenant: visitor, name: "investigate" }, () =>
    investigateAndSave(id.data),
  );
  if (!state.problem) refresh();
  return state;
}

export async function attachRecording(
  _: AttachState,
  formData: FormData,
): Promise<AttachState> {
  // TODO(auth): require a signed-in user who may change this request.
  const visitor = await visitorId();
  if (!visitor) return { problem: NO_SESSION };
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return {};
  const file = formData.get("recording");
  if (!(file instanceof File)) return { problem: UNREADABLE };

  const state = await withTrace(
    { tenant: visitor, name: "recording.attach" },
    () => attachAndSave(id.data, file),
  );
  if (!state.problem) refresh();
  return state;
}

export async function askAboutRecording(
  recordingId: string,
  _: QuestionState,
  formData: FormData,
): Promise<QuestionState> {
  // TODO(auth): require a signed-in user who may read this request.
  const visitor = await visitorId();
  if (!visitor) return { problem: NO_SESSION };
  const question = formData.get("question");
  return withTrace({ tenant: visitor, name: "recording.ask" }, () =>
    answerAbout(recordingId, typeof question === "string" ? question : ""),
  );
}
