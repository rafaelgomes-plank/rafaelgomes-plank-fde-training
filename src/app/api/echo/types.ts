import { z } from "zod";

export const EchoRequestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
});

export const EchoResponseSchema = z.object({
  message: z.string(),
  receivedAt: z.iso.datetime(),
});

export const ErrorResponseSchema = z.object({
  error: z.string(),
  issues: z
    .array(z.object({ path: z.string(), message: z.string() }))
    .optional(),
});

export type EchoRequest = z.infer<typeof EchoRequestSchema>;
export type EchoResponse = z.infer<typeof EchoResponseSchema>;
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
