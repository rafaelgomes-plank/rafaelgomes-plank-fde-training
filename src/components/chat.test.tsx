// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MESSAGE_TOO_LONG } from "@/app/api/chat/types";
import { Chat } from "@/components/chat";
import { MODEL_DOWN, TOO_MANY_MESSAGES } from "@/lib/chat-message";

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

  const tooLong = () =>
    Response.json(
      {
        error: "Invalid request",
        issues: [{ path: "messages", message: MESSAGE_TOO_LONG }],
      },
      { status: 400 },
    );

  it("puts a message refused for its length back in the box and leaves it out of the next request", async () => {
    const fetch = vi.fn(async (url: string, init: RequestInit) => tooLong());
    vi.stubGlobal("fetch", fetch);
    const save = vi.fn();
    render(<Chat id="c1" initialMessages={[]} onMessages={save} />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox");

    await userEvent.type(box, "A very long question{Enter}");

    expect((await screen.findByRole("alert")).textContent).toBe(
      MESSAGE_TOO_LONG,
    );
    expect(box.value).toBe("A very long question");
    expect(screen.getAllByText("A very long question")).toEqual([box]);
    expect(save).not.toHaveBeenCalled();

    await userEvent.clear(box);
    await userEvent.type(box, "A short one{Enter}");

    const [, init] = fetch.mock.calls[1];
    expect(JSON.parse(String(init.body)).messages).toEqual([
      expect.objectContaining({
        parts: [{ type: "text", text: "A short one" }],
      }),
    ]);
  });

  it("takes a saved question back when a retry refuses it for its length", async () => {
    vi.stubGlobal("fetch", async () => tooLong());
    const question = {
      id: "m1",
      role: "user" as const,
      parts: [{ type: "text" as const, text: "A very long question" }],
    };
    const save = vi.fn();
    render(<Chat id="c1" initialMessages={[question]} onMessages={save} />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox");

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      MESSAGE_TOO_LONG,
    );
    expect(box.value).toBe("A very long question");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(save).toHaveBeenLastCalledWith([]);
  });

  it("empties a chat saved since it opened when its retry is too long", async () => {
    const answers = [new Response("down", { status: 503 }), tooLong()];
    // A reply that takes no time never shows as busy, so nothing is saved.
    vi.stubGlobal("fetch", async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return answers.shift();
    });
    const save = vi.fn();
    render(<Chat id="c1" initialMessages={[]} onMessages={save} />);
    await userEvent.type(screen.getByRole("textbox"), "A question{Enter}");

    await userEvent.click(
      await screen.findByRole("button", { name: "Try again" }),
    );

    await screen.findByText(MESSAGE_TOO_LONG);
    expect(save).toHaveBeenLastCalledWith([]);
  });

  it("keeps the question and offers to try again when no model answers", async () => {
    const chunk = { type: "error", errorText: MODEL_DOWN };
    vi.stubGlobal(
      "fetch",
      async () => new Response(`data: ${JSON.stringify(chunk)}\n\n`),
    );
    render(<Chat id="c1" initialMessages={[]} />);

    await userEvent.type(screen.getByRole("textbox"), "Who approves?{Enter}");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "WorkBot can't reach its model right now. Try again in a minute.Try again",
    );
    expect(screen.getByText("Who approves?")).toBeDefined();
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
