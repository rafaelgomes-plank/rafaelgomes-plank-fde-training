"use client";

import { useChat } from "@ai-sdk/react";
import { APICallError } from "ai";
import {
  type KeyboardEvent,
  type SubmitEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { MESSAGE_TOO_LONG } from "@/app/api/chat/types";
import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  type ChatMessage,
  isToolPart,
  messageText,
  MODEL_DOWN,
  REPLY_FAILED,
  TOO_MANY_MESSAGES,
} from "@/lib/chat-message";

// Renders the stream at most this often, in milliseconds.
const THROTTLE_MS = 100;
// Within this many pixels of the end, the reader counts as being at the bottom.
const BOTTOM_PX = 32;

function hasContent(message: ChatMessage | undefined): boolean {
  if (message?.role !== "assistant") return false;
  return message.parts.some(
    (part) => isToolPart(part) || (part.type === "text" && part.text !== ""),
  );
}

function isRateLimited(error: Error | undefined): boolean {
  return APICallError.isInstance(error) && error.statusCode === 429;
}

// Sending it again can't work, unlike after a rate limit.
function isTooLong(error: Error | undefined): boolean {
  if (!APICallError.isInstance(error)) return false;
  return error.responseBody?.includes(MESSAGE_TOO_LONG) ?? false;
}

function errorText(error: Error | undefined): string {
  if (isTooLong(error)) return MESSAGE_TOO_LONG;
  if (isRateLimited(error)) return TOO_MANY_MESSAGES;
  if (error?.message === MODEL_DOWN) return MODEL_DOWN;
  return REPLY_FAILED;
}

type ChatProps = {
  id: string;
  initialMessages: ChatMessage[];
  onBusyChange?(busy: boolean): void;
  onMessages?(messages: ChatMessage[]): void;
};

export function Chat({
  id,
  initialMessages,
  onBusyChange,
  onMessages,
}: ChatProps) {
  const [input, setInput] = useState("");
  // Whether the last request was a retry of a saved question, not a new message.
  const [retried, setRetried] = useState(false);
  const {
    messages,
    setMessages,
    sendMessage,
    status,
    error,
    stop,
    regenerate,
  } = useChat<ChatMessage>({
    id,
    messages: initialMessages,
    throttle: THROTTLE_MS,
    onError(error) {
      if (isTooLong(error)) return takeBack();
      if (isRateLimited(error) && !retried) takeBack();
    },
  });
  const list = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const wasBusy = useRef(false);
  // A saved chat that is emptied must be saved too; a new one gets no entry.
  const saved = useRef(initialMessages.length > 0);

  const retryable = !isTooLong(error) && (!isRateLimited(error) || retried);
  const busy = status === "submitted" || status === "streaming";
  const unanswered = status === "ready" && messages.at(-1)?.role === "user";

  // Before paint, so the list is locked as soon as the question shows.
  useLayoutEffect(() => {
    if (busy === wasBusy.current) return;
    wasBusy.current = busy;
    onBusyChange?.(busy);
    // Once per reply, however it ends, not once per token.
    if (busy || (messages.length === 0 && !saved.current)) return;
    saved.current = true;
    onMessages?.(messages);
  }, [busy, messages, onBusyChange, onMessages]);

  const latest = useRef({ messages, busy, stop, onMessages });
  useLayoutEffect(() => {
    latest.current = { messages, busy, stop, onMessages };
  });

  // Leaving mid-reply, to another page or site, stops it and keeps what arrived.
  useEffect(() => {
    function stopAndSave() {
      const { messages, busy, stop, onMessages } = latest.current;
      if (!busy) return;
      stop();
      onMessages?.(messages);
    }
    window.addEventListener("pagehide", stopAndSave);
    return () => {
      window.removeEventListener("pagehide", stopAndSave);
      stopAndSave();
    };
  }, []);

  useLayoutEffect(() => {
    if (!list.current || !following.current) return;
    list.current.scrollTop = list.current.scrollHeight;
  }, [messages, status]);

  // Moves the refused message from the list to the box, before anything typed since.
  function takeBack() {
    let refused = "";
    setMessages((current) => {
      const last = current.findLastIndex(({ role }) => role === "user");
      if (last === -1) return current;
      refused = messageText(current[last]);
      return current.slice(0, last);
    });
    setInput((typed) => [refused, typed].filter(Boolean).join("\n\n"));
  }

  function trackPosition() {
    if (!list.current) return;
    const { scrollHeight, scrollTop, clientHeight } = list.current;
    following.current = scrollHeight - scrollTop - clientHeight < BOTTOM_PX;
  }

  function send() {
    const text = input.trim();
    if (!text || busy) return;
    following.current = true;
    setInput("");
    setRetried(false);
    sendMessage({ text });
  }

  function retry() {
    setRetried(true);
    regenerate();
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    send();
  }

  function sendOnEnter(event: KeyboardEvent) {
    // Enter also confirms a character in some input methods.
    if (event.key !== "Enter" || event.shiftKey) return;
    // Safari reports that Enter with key code 229 instead of isComposing.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    send();
  }

  const retryButton = (
    <Button type="button" variant="outline" size="sm" onClick={retry}>
      Try again
    </Button>
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        ref={list}
        onScroll={trackPosition}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-8">
          {messages.map((message, i) => (
            <Message
              key={message.id}
              message={message}
              active={busy && i === messages.length - 1}
            />
          ))}
          {busy && !hasContent(messages.at(-1)) && (
            <span
              role="status"
              aria-label="Waiting for WorkBot"
              className="size-2.5 animate-pulse rounded-full bg-foreground"
            />
          )}
          {status === "error" && (
            <div role="alert" className="flex items-center gap-3 text-sm">
              <p className="text-destructive">{errorText(error)}</p>
              {retryable && retryButton}
            </div>
          )}
          {unanswered && <div>{retryButton}</div>}
        </div>
      </div>
      <div className="border-t">
        <form
          onSubmit={submit}
          className="mx-auto flex w-full max-w-2xl items-end gap-3 px-6 py-4"
        >
          <Textarea
            aria-label="Message WorkBot"
            placeholder="Message WorkBot"
            rows={1}
            className="max-h-48 min-h-9 resize-none"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={sendOnEnter}
          />
          {busy ? (
            <Button type="button" variant="outline" size="lg" onClick={stop}>
              Stop
            </Button>
          ) : (
            <Button type="submit" size="lg" disabled={!input.trim()}>
              Send
            </Button>
          )}
        </form>
      </div>
    </div>
  );
}
