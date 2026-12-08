import { z } from "zod";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

export const EchoRequestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
});

export const EchoResponseSchema = z.object({
  message: z.string(),
  receivedAt: z.iso.datetime(),
});

export type EchoRequest = z.infer<typeof EchoRequestSchema>;
export type EchoResponse = z.infer<typeof EchoResponseSchema>;
