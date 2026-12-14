import { memo } from "react";

import { Markdown } from "@/components/markdown";
import { Notice } from "@/components/notice";
import { ToolCall } from "@/components/tool-call";
import {
  type ChatMessage,
  type ChatPart,
  isToolPart,
  messageText,
} from "@/lib/chat-message";

function Part({ part, active }: { part: ChatPart; active: boolean }) {
  if (part.type === "text") {
    return <Markdown streaming={active}>{part.text}</Markdown>;
  }
  if (isToolPart(part)) return <ToolCall part={part} active={active} />;
  return null;
}

type MessageProps = {
  message: ChatMessage;
  // The message is still streaming.
  active: boolean;
};

export const Message = memo(function Message({
  message,
  active,
}: MessageProps) {
  if (message.role === "user") {
    return (
      <div className="max-w-[85%] self-end rounded-2xl bg-muted px-4 py-2 whitespace-pre-wrap wrap-anywhere">
        {messageText(message)}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {message.metadata?.memoryUnavailable && (
        <Notice>
          WorkBot couldn&apos;t reach its memories. This reply doesn&apos;t use
          them, and nothing from it will be remembered.
        </Notice>
      )}
      {message.parts.map((part, i) => (
        <Part key={i} part={part} active={active} />
      ))}
      {message.metadata?.cutShort && (
        <p className="text-sm text-muted-foreground">
          This reply was cut short because it reached its limit.
        </p>
      )}
    </div>
  );
});
