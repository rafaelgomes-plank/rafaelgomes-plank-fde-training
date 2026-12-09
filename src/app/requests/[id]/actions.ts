"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { track } from "@/lib/analytics";
import { RequestStatus } from "@/lib/request-model";
import { getRequest, updateRequest } from "@/lib/requests";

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
  const before = await getRequest(id);
  if (!before) return;
  const updated = await updateRequest(id, { status });
  if (!updated) return;

  if (before.status !== updated.status) {
    await track("request_status_changed", {
      requestId: updated.id,
      team: updated.team,
      fromStatus: before.status,
      toStatus: updated.status,
    });
  }
  refresh();
}
