import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminAssistant } from "@/components/admin-assistant";
import type { Chat } from "@/components/chat";

type ChatProps = Parameters<typeof Chat>[0];

const chat = vi.hoisted(() => ({ props: [] as unknown[] }));

vi.mock("@/components/chat", () => ({
  Chat: (props: ChatProps) => {
    chat.props.push(props);
    return null;
  },
}));

// Already settled, so use() reads it without suspending.
vi.mock("next/cache", () => ({
  io: () => Object.assign(Promise.resolve(), { status: "fulfilled" }),
}));

function renderedChat(): ChatProps {
  renderToStaticMarkup(<AdminAssistant />);
  return chat.props.at(-1) as ChatProps;
}

describe("AdminAssistant", () => {
  beforeEach(() => {
    chat.props = [];
  });

  it("starts an empty conversation with a new id on each load", () => {
    const first = renderedChat();
    const second = renderedChat();

    expect(first.initialMessages).toEqual([]);
    expect(second.initialMessages).toEqual([]);
    expect(first.id).not.toBe(second.id);
  });

  it("gives the chat nowhere to save its messages", () => {
    expect(renderedChat().onMessages).toBeUndefined();
  });
});
