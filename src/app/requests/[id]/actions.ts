"use server";

import { refresh } from "next/cache";
import { z } from "zod";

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
  if (!(await updateRequest(id, { status }))) return;

  refresh();
}
