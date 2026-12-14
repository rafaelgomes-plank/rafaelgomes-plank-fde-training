import { z } from "zod";

import { newWorkRequestSchema, workRequestSchema } from "@/lib/request-model";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

export const ListRequestsResponseSchema = z.object({
  requests: z.array(workRequestSchema),
});

export const CreateRequestBodySchema = newWorkRequestSchema.extend({
  // The page that files the request, for analytics.
  source: z
    .literal("dashboards", { error: 'Source must be "dashboards".' })
    .optional(),
});

export const CreateRequestResponseSchema = workRequestSchema;

export type ListRequestsResponse = z.infer<typeof ListRequestsResponseSchema>;
export type CreateRequestBody = z.infer<typeof CreateRequestBodySchema>;
export type CreateRequestResponse = z.infer<typeof CreateRequestResponseSchema>;
