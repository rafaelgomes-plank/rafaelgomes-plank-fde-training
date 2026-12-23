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

  it("keeps the question in the conversation when the rate limit refuses a retry", async () => {
    const answers = [
      new Response("down", { status: 503 }),
      Response.json({ error: TOO_MANY_MESSAGES }, { status: 429 }),
    ];
    vi.stubGlobal("fetch", async () => answers.shift());
    const save = vi.fn();
    render(<Chat id="c1" initialMessages={[]} onMessages={save} />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox");
    await userEvent.type(box, "Who approves this?{Enter}");

    await userEvent.click(
      await screen.findByRole("button", { name: "Try again" }),
    );

    await screen.findByText(TOO_MANY_MESSAGES);
    expect(screen.getByText("Who approves this?")).toBeTruthy();
    expect(box.value).toBe("");
    expect(save).toHaveBeenLastCalledWith([
      expect.objectContaining({ role: "user" }),
    ]);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("offers to try again when a saved conversation ends on a question", async () => {
    const fetch = vi.fn(
      async (url: string, init: RequestInit) => new Promise<Response>(() => {}),
    );
    vi.stubGlobal("fetch", fetch);
    const question = {
      id: "m1",
      role: "user" as const,
      parts: [{ type: "text" as const, text: "Who approves this?" }],
    };
    render(<Chat id="c1" initialMessages={[question]} />);

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(fetch).toHaveBeenCalledOnce();
    const [, init] = fetch.mock.calls[0];
    expect(JSON.parse(String(init.body)).messages).toEqual([question]);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});
