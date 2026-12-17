"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { track } from "@/lib/analytics";
import {
  investigateAndSave,
  type InvestigationState,
} from "@/lib/request-investigation";
import { RequestStatus } from "@/lib/request-model";
import { updateRequest } from "@/lib/requests";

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
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return {};

  const state = await investigateAndSave(id.data);
  if (!state.problem) refresh();
  return state;
}
