import { z } from "zod";

import { issueSchema } from "@/lib/unified";

export type { ErrorResponse } from "@/lib/api-errors";

// The parts of an `issues` event that WorkBot reads. The issue is kept whole.
export const DeliverySchema = z.object({
  action: z.string(),
  repository: z.object({ full_name: z.string() }),
  issue: z
    .unknown()
    .refine((issue) => issueSchema.safeParse(issue).success, "Not an issue"),
});

export type WebhookResponse = { id: string };
