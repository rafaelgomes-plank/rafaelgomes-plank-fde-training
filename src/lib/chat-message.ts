import { isToolUIPart, type UIMessage } from "ai";
import { z } from "zod";

export const ChatMetadataSchema = z
  .object({
    // The reply stopped at the token or step limit.
    cutShort: z.boolean().optional(),
  })
  .optional();

export type ChatMessage = UIMessage<z.infer<typeof ChatMetadataSchema>>;

export type ChatPart = ChatMessage["parts"][number];

export type ToolPart = Extract<ChatPart, { toolCallId: string }>;

export function isToolPart(part: ChatPart): part is ToolPart {
  return isToolUIPart(part);
}
