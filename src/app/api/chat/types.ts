import { z } from "zod";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

// The messages themselves are checked against the chat's tools in `parseMessages`.
export const ChatRequestSchema = z.object({
  id: z.string().min(1),
  messages: z.array(z.unknown()).min(1),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;
