import { z } from "zod";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

// The messages themselves are checked against the chat's tools in `parseMessages`.
export const ChatRequestSchema = z.object({
  id: z.string().min(1),
  messages: z.array(z.unknown()).min(1),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

// Only the newest message's text is capped: the browser sends its whole history.
export const NewestTextSchema = z.object({
  messages: z.string().max(10_000, "Message is over 10,000 characters"),
});
