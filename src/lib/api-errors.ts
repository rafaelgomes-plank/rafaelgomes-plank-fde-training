import { z } from "zod";

// The error body every API route returns.
export const ErrorResponseSchema = z.object({
  error: z.string(),
  issues: z
    .array(z.object({ path: z.string(), message: z.string() }))
    .optional(),
});

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
