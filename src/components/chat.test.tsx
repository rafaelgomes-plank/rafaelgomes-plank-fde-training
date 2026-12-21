// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Chat } from "@/components/chat";
import { TOO_MANY_MESSAGES } from "@/lib/chat-message";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Chat", () => {
  it("puts a message refused by the rate limit back in the box", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ error: TOO_MANY_MESSAGES }, { status: 429 }),
    );
    const save = vi.fn();
    render(<Chat id="c1" initialMessages={[]} onMessages={save} />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox");

    await userEvent.type(box, "Who approves this?{Enter}");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "You've sent a lot of messages. Try again in a few minutes.",
    );
    expect(box.value).toBe("Who approves this?");
    expect(screen.getAllByText("Who approves this?")).toEqual([box]);
    expect(save).not.toHaveBeenCalled();
  });
});
