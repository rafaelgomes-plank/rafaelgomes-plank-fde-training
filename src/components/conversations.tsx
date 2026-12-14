"use client";

import { io } from "next/cache";
import { use, useCallback, useState, useSyncExternalStore } from "react";

import { Chat } from "@/components/chat";
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import type { ChatMessage } from "@/lib/chat-message";
import {
  getConversations,
  getServerConversations,
  saveConversations,
  subscribe,
  upsert,
} from "@/lib/conversations";
import { cn } from "@/lib/utils";

const noop = () => () => {};

// False on the server and in the browser's first render, which must match it.
function useHydrated() {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

export function Conversations() {
  // Keeps the id below out of the prerendered page.
  use(io());
  const [newId] = useState(() => crypto.randomUUID());
  const [selectedId, setSelectedId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const conversations = useSyncExternalStore(
    subscribe,
    getConversations,
    getServerConversations,
  );

  // Picked once, so a save in another tab doesn't switch this one.
  const hydrated = useHydrated();
  if (hydrated && selectedId === undefined) {
    setSelectedId(conversations[0]?.id ?? newId);
  }

  const activeId = selectedId ?? "";
  const active = conversations.find(({ id }) => id === activeId);

  const save = useCallback(
    (messages: ChatMessage[]) =>
      saveConversations(upsert(getConversations(), activeId, messages)),
    [activeId],
  );

  return (
    <>
      <aside className="flex gap-3 border-b p-4 md:w-60 md:shrink-0 md:flex-col md:border-r md:border-b-0">
        <Button
          type="button"
          variant="outline"
          className="max-md:order-last"
          disabled={busy}
          onClick={() => setSelectedId(crypto.randomUUID())}
        >
          New chat
        </Button>
        <NativeSelect
          aria-label="Conversation"
          className="min-w-0 flex-1 md:hidden"
          value={activeId}
          disabled={busy}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          {!active && (
            <NativeSelectOption value={activeId}>New chat</NativeSelectOption>
          )}
          {conversations.map(({ id, title }) => (
            <NativeSelectOption key={id} value={id}>
              {title}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <nav
          aria-label="Conversations"
          className="min-h-0 overflow-y-auto max-md:hidden"
        >
          <ul className="flex flex-col gap-1">
            {conversations.map(({ id, title }) => (
              <li key={id}>
                <Button
                  type="button"
                  variant="ghost"
                  aria-current={id === activeId ? "true" : undefined}
                  className={cn(
                    "w-full justify-start",
                    id === activeId && "bg-muted",
                  )}
                  disabled={busy}
                  onClick={() => setSelectedId(id)}
                >
                  <span className="truncate">{title}</span>
                </Button>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
      {selectedId !== undefined && (
        <Chat
          key={selectedId}
          id={selectedId}
          initialMessages={active?.messages ?? []}
          onBusyChange={setBusy}
          onMessages={save}
        />
      )}
    </>
  );
}
