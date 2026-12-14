import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChatMessage } from "@/lib/chat-message";
import type { Conversation } from "@/lib/conversations";

const message = (text: string): ChatMessage => ({
  id: text,
  role: "user",
  parts: [{ type: "text", text }],
});

const conversation = (id: string): Conversation => ({
  id,
  title: id,
  messages: [message(id)],
});

// A browser's storage that holds at most `quota` characters.
function fakeStorage(quota = Infinity) {
  let value: string | null = null;
  return {
    getItem: vi.fn(() => value),
    setItem: vi.fn((_: string, next: string) => {
      if (next.length > quota) throw new Error("QuotaExceededError");
      value = next;
    }),
  };
}

// A fresh module per test, since the store keeps state in it.
async function store(storage: object = fakeStorage()) {
  vi.stubGlobal("localStorage", storage);
  return import("@/lib/conversations");
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("window", new EventTarget());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("upsert", () => {
  it("titles a new conversation with its first question", async () => {
    const { upsert } = await store();

    const [first] = upsert([], "a", [message("What is 2 + 2?"), message("x")]);

    expect(first.title).toBe("What is 2 + 2?");
  });

  it("keeps the title and moves the conversation to the front", async () => {
    const { upsert } = await store();

    const list = upsert([conversation("b"), conversation("a")], "a", [
      message("new"),
    ]);

    expect(list.map(({ id, title }) => [id, title])).toEqual([
      ["a", "a"],
      ["b", "b"],
    ]);
    expect(list[0].messages).toEqual([message("new")]);
  });
});

describe("the stored list", () => {
  it("survives a reload and tells subscribers about a save", async () => {
    const storage = fakeStorage();
    const { saveConversations, subscribe } = await store(storage);
    const listener = vi.fn();
    subscribe(listener);

    saveConversations([conversation("a")]);

    expect(listener).toHaveBeenCalledOnce();
    vi.resetModules();
    const reloaded = await store(storage);
    expect(reloaded.getConversations()).toEqual([conversation("a")]);
  });

  it("tells subscribers when another tab saves, until they unsubscribe", async () => {
    const { subscribe } = await store();
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);

    window.dispatchEvent(new Event("storage"));
    unsubscribe();
    window.dispatchEvent(new Event("storage"));

    expect(listener).toHaveBeenCalledOnce();
  });

  it("returns the same array while the data is unchanged", async () => {
    const { getConversations, saveConversations } = await store();
    saveConversations([conversation("a")]);

    expect(getConversations()).toBe(getConversations());
  });

  it("is empty and constant on the server", async () => {
    const { getServerConversations } = await store();

    expect(getServerConversations()).toEqual([]);
    expect(getServerConversations()).toBe(getServerConversations());
  });

  it.each([
    "not json",
    "{}",
    '[{"id":1},null]',
    '[{"id":"a","title":"a","messages":[{"parts":[null]}]}]',
    '[{"id":"a","title":"a","messages":[{"parts":[{"type":"text"}]}]}]',
  ])("ignores stored data it can't use: %s", async (raw) => {
    const { getConversations } = await store({ getItem: () => raw });

    expect(getConversations()).toEqual([]);
  });

  it("drops the oldest conversations when the storage is full", async () => {
    const two = JSON.stringify([conversation("a"), conversation("b")]).length;
    const { getConversations, saveConversations } = await store(
      fakeStorage(two),
    );

    saveConversations(["c", "b", "a"].map(conversation));

    expect(getConversations().map(({ id }) => id)).toEqual(["c", "b"]);
  });

  it("keeps the list in memory when the storage is blocked", async () => {
    const blocked = () => {
      throw new Error("SecurityError");
    };
    const { getConversations, saveConversations } = await store({
      getItem: blocked,
      setItem: blocked,
    });
    expect(getConversations()).toEqual([]);

    saveConversations([conversation("a")]);

    expect(getConversations()).toEqual([conversation("a")]);
  });
});
