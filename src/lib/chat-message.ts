import { isToolUIPart, type UIMessage } from "ai";
import { z } from "zod";

export const ChatMetadataSchema = z
  .object({
    // The reply stopped at the token or step limit.
    cutShort: z.boolean().optional(),
    // What WorkBot remembers couldn't be read for this reply.
    memoryUnavailable: z.boolean().optional(),
  })
  .optional();

export type ChatMessage = UIMessage<z.infer<typeof ChatMetadataSchema>>;

export function messageText(message: ChatMessage): string {
  return message.parts
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
}

export type ChatPart = ChatMessage["parts"][number];

export type ToolPart = Extract<ChatPart, { toolCallId: string }>;

export function isToolPart(part: ChatPart): part is ToolPart {
  return isToolUIPart(part);
}
