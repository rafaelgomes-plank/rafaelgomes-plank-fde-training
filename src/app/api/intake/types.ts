import { z } from "zod";

import { workRequestSchema } from "@/lib/request-model";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

export const IntakeBodySchema = z.object({
  message: z
    .string({ error: "Enter a message." })
    .trim()
    .min(10, { error: "Message must be at least 10 characters." })
    .max(10_000, { error: "Message must be 10,000 characters or fewer." }),
});

export const IntakeResponseSchema = workRequestSchema;

export type IntakeBody = z.infer<typeof IntakeBodySchema>;
export type IntakeResponse = z.infer<typeof IntakeResponseSchema>;
