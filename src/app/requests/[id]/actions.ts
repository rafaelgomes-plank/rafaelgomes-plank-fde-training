"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { RequestStatus } from "@/lib/request-schema";
import { updateRequest } from "@/lib/requests";

const statusChangeSchema = z.object({
  id: z.uuid(),
  status: z.enum(RequestStatus),
});

export async function changeRequestStatus(formData: FormData): Promise<void> {
  // TODO(auth): require a signed-in user here who may change this request.
  // Server Actions are public endpoints: anyone can call this one until then.
  const result = statusChangeSchema.safeParse({
    id: formData.get("id"),
    status: formData.get("status"),
  });
  // An unknown id or status changes nothing.
  if (!result.success) return;

  const { id, status } = result.data;
  if (!updateRequest(id, { status })) return;

  refresh();
}
