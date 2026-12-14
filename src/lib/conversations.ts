import type { ChatMessage } from "@/lib/chat-message";

export type Conversation = {
  id: string;
  title: string;
  messages: ChatMessage[];
};

const STORAGE_KEY = "workbot:conversations";
const EMPTY: Conversation[] = [];

const listeners = new Set<() => void>();

// Holds the list when the browser's storage refuses it, until the page reloads.
let memory: string | undefined;

// The same raw string returns the same array, so React doesn't re-render.
let cache = { raw: "", list: EMPTY };

function readRaw(): string {
  if (memory !== undefined) return memory;
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function isPart(value: unknown): boolean {
  const part = value as { type?: unknown; text?: unknown } | null;
  if (typeof part?.type !== "string") return false;
  return part.type !== "text" || typeof part.text === "string";
}

function isConversation(value: unknown): value is Conversation {
  const item = value as Partial<Conversation> | null;
  return (
    typeof item?.id === "string" &&
    typeof item.title === "string" &&
    Array.isArray(item.messages) &&
    item.messages.every(
      (message) => Array.isArray(message?.parts) && message.parts.every(isPart),
    )
  );
}

function parse(raw: string): Conversation[] {
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.filter(isConversation) : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Fires when another tab saves.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function getConversations(): Conversation[] {
  const raw = readRaw();
  if (raw !== cache.raw) cache = { raw, list: parse(raw) };
  return cache.list;
}

export function getServerConversations(): Conversation[] {
  return EMPTY;
}

function write(list: Conversation[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

// Drops the oldest conversations until the list fits.
export function saveConversations(list: Conversation[]) {
  let size = list.length;
  while (size > 0 && !write(list.slice(0, size))) size--;
  memory = size === 0 && list.length > 0 ? JSON.stringify(list) : undefined;
  listeners.forEach((listener) => listener());
}

function firstQuestion(messages: ChatMessage[]): string {
  const question = messages.find((message) => message.role === "user");
  return (question?.parts ?? [])
    .map((part) => (part.type === "text" ? part.text : ""))
    .join(" ")
    .trim();
}

// Keeps the title it already has, and moves the conversation to the front.
export function upsert(
  list: Conversation[],
  id: string,
  messages: ChatMessage[],
): Conversation[] {
  const saved = list.find((conversation) => conversation.id === id);
  const title = saved?.title ?? firstQuestion(messages);
  return [
    { id, title, messages },
    ...list.filter((conversation) => conversation.id !== id),
  ];
}
