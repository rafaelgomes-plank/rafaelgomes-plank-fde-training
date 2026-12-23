import { z } from "zod";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

// The messages themselves are checked against the chat's tools in `parseMessages`.
export const ChatRequestSchema = z.object({
  id: z.string().min(1),
  messages: z.array(z.unknown()).min(1),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

// The chat shows this as it is, and knows the refusal by it.
export const MESSAGE_TOO_LONG =
  "Your message is too long. The limit is 10,000 characters.";

// Only the newest message's text is capped: the browser sends its whole history.
export const NewestTextSchema = z.object({
  messages: z.string().max(10_000, MESSAGE_TOO_LONG),
});
