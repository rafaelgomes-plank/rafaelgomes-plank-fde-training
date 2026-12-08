import { z } from "zod";

import { newWorkRequestSchema, workRequestSchema } from "@/lib/request-schema";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

// GET takes no input.
export const ListRequestsResponseSchema = z.object({
  requests: z.array(workRequestSchema),
});

// The same rules the new request form applies.
export const CreateRequestBodySchema = newWorkRequestSchema;

export const CreateRequestResponseSchema = workRequestSchema;

export type ListRequestsResponse = z.infer<typeof ListRequestsResponseSchema>;
export type CreateRequestBody = z.infer<typeof CreateRequestBodySchema>;
export type CreateRequestResponse = z.infer<typeof CreateRequestResponseSchema>;
