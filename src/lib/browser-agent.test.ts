import { afterEach, describe, expect, it, vi } from "vitest";

import { Action, browse, type Browser, startBounds } from "@/lib/browser-agent";
import { type Scripted, scriptedModel } from "@/lib/chat-test-utils";

const START = "http://portal.example.com/";
const why = "because";

function fakeBrowser(changes: Partial<Browser> = {}) {
  let url = "about:blank";
  const browser: Browser = {
    goto: vi.fn(async (to: string) => {
      url = to;
      return [];
    }),
    screenshot: vi.fn(async () => new Uint8Array([1, 2, 3])),
    click: vi.fn(async () => []),
    type: vi.fn(async () => []),
    press: vi.fn(async () => []),
    scroll: vi.fn(async () => []),
    wait: vi.fn(async () => []),
    url: () => url,
    close: vi.fn(async () => {}),
    ...changes,
  };
  return browser;
}

function says(next: unknown): Scripted {
  return { text: JSON.stringify({ next }) };
}

const CLICK = { action: "click", x: 10, y: 20, why };
const DONE = { action: "done", result: "Paid", why };

// Plays the replies and returns what the model was sent.
async function run(
  replies: Parameters<typeof scriptedModel>,
  browser = fakeBrowser(),
  options: Parameters<typeof browse>[4] = {},
) {
  const model = scriptedModel(...replies);
  const result = await browse("Find it", START, model, browser, options);
  const prompts = model.doGenerateCalls.map(({ prompt }) => prompt);
  return { result, browser, prompts };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("browse", () => {
  it("runs 4 steps to done", async () => {
    const on = vi.fn();
    const { result, browser, prompts } = await run(
      [
        says(CLICK),
        says({ action: "type", text: "INV-1", why }),
        says({ action: "press", key: "Enter", why }),
        says(DONE),
      ],
      undefined,
      { on: { action: on } },
    );

    expect(result).toMatchObject({ done: true, text: "Paid", url: START });
    expect(result.usage).toEqual({ input_tokens: 40, output_tokens: 20 });
    expect(browser.click).toHaveBeenCalledWith(10, 20);
    expect(browser.type).toHaveBeenCalledWith("INV-1");
    expect(browser.press).toHaveBeenCalledWith("Enter");
    expect(browser.close).toHaveBeenCalledOnce();
    expect(on.mock.calls.map(([action]) => action.action)).toEqual([
      "goto",
      "click",
      "type",
      "press",
    ]);
    const last = JSON.stringify(prompts[3]);
    for (const sent of ["Find it", START, "because", "INV-1", "1024 by 768"]) {
      expect(last).toContain(sent);
    }
    expect(last).toContain("image/png");
  });

  it("scrolls up and down, waits and opens an address", async () => {
    const { browser } = await run([
      says({ action: "scroll", to: "up", pixels: 300, why }),
      says({ action: "scroll", to: "down", pixels: 400, why }),
      says({ action: "wait", seconds: 2, why }),
      says({ action: "goto", url: "https://example.com/", why }),
      says(DONE),
    ]);

    expect(browser.scroll).toHaveBeenNthCalledWith(1, -300);
    expect(browser.scroll).toHaveBeenNthCalledWith(2, 400);
    expect(browser.wait).toHaveBeenCalledWith(2);
    expect(browser.goto).toHaveBeenLastCalledWith("https://example.com/");
  });

  it("ends on give_up with the reason", async () => {
    const { result, browser } = await run([
      says({ action: "give_up", reason: "It needs a password", why }),
    ]);

    expect(result).toMatchObject({
      outcome: "gave_up",
      done: false,
      text: "It needs a password",
    });
    expect(browser.close).toHaveBeenCalledOnce();
  });

  it("ends at the step limit and keeps the steps", async () => {
    const { result, browser } = await run(
      [says(CLICK), says(CLICK), says(DONE)],
      undefined,
      { maxSteps: 2 },
    );

    expect(result).toMatchObject({
      done: false,
      outcome: "steps",
      text: "Stopped after 2 steps",
    });
    expect(result.steps.map(({ action }) => action)).toEqual([
      "goto",
      "click",
      "click",
    ]);
    expect(browser.close).toHaveBeenCalledOnce();
  });

  it("writes failed and blocked actions into the history", async () => {
    const goto = vi.fn().mockRejectedValue(new Error("net::ERR_FAILED"));
    const click = vi
      .fn()
      .mockResolvedValueOnce(["blocked POST http://a/"])
      .mockRejectedValueOnce(new Error("took over 30 seconds"));
    const { result, prompts } = await run(
      [says(CLICK), says(CLICK), says(DONE)],
      fakeBrowser({ goto, click }),
    );

    expect(result.done).toBe(true);
    expect(result.steps.map(({ outcome }) => outcome)).toEqual([
      "page did not load",
      "done; blocked POST http://a/",
      "took over 30 seconds",
    ]);
    expect(JSON.stringify(prompts[0])).toContain("page did not load");
  });

  it.each([
    ["a click outside the view", { ...CLICK, x: 1024 }],
    ["an unknown action", { action: "download", why }],
    ["an action without a reason", { action: "click", x: 1, y: 1 }],
  ])("asks once more after %s", async (_, invalid) => {
    const { result, browser } = await run([says(invalid), says(DONE)]);

    expect(result.done).toBe(true);
    expect(result.usage.input_tokens).toBe(20);
    expect(browser.click).not.toHaveBeenCalled();
  });

  it("ends after a second invalid action", async () => {
    const invalid = says({ action: "download", why });
    const { result, browser } = await run([invalid, invalid, says(DONE)]);

    expect(result).toMatchObject({
      done: false,
      text: "The model's action wasn't valid twice in a row",
    });
    expect(browser.close).toHaveBeenCalledOnce();
  });

  it("ends with the error when the model or the screenshot fails", async () => {
    const failing = async () => {
      throw new Error("overloaded");
    };
    const model = await run([failing]);
    expect(model.result).toMatchObject({ done: false, text: "overloaded" });

    const screenshot = vi.fn().mockRejectedValue(new Error("crashed"));
    const page = await run([says(DONE)], fakeBrowser({ screenshot }));
    expect(page.result).toMatchObject({ done: false, text: "crashed" });
    expect(page.browser.close).toHaveBeenCalledOnce();
  });

  it("ends when the model takes over 45 seconds", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const late = async () => {
      throw new DOMException("timed out", "TimeoutError");
    };
    const { result } = await run([late]);

    expect(timeout).toHaveBeenCalledWith(45_000);
    expect(result.text).toBe("The model took over 45 seconds");
  });

  it("reports each model call's tokens and how it ended", async () => {
    const spend = vi.fn();
    const { result } = await run([says(CLICK), says(DONE)], undefined, {
      on: { spend },
    });

    expect(result.outcome).toBe("done");
    expect(spend.mock.calls).toEqual([
      [{ input_tokens: 10, output_tokens: 5 }],
      [{ input_tokens: 10, output_tokens: 5 }],
    ]);
  });

  it("closes the browser at once when its signal is aborted", async () => {
    const controller = new AbortController();
    const late = ({ abortSignal }: { abortSignal?: AbortSignal }) =>
      new Promise<never>((_, reject) => {
        abortSignal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        );
        controller.abort();
      });
    const { result, browser } = await run([late], undefined, {
      signal: controller.signal,
    });

    expect(result).toMatchObject({ done: false, outcome: "failed" });
    expect(browser.close).toHaveBeenCalled();

    const aborted = await run([says(DONE)], undefined, {
      signal: AbortSignal.abort(),
    });
    expect(aborted.result.outcome).toBe("failed");
    expect(aborted.browser.goto).not.toHaveBeenCalled();
    expect(aborted.browser.close).toHaveBeenCalledOnce();
  });

  it("stops after 5 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const click = vi.fn(async () => {
      vi.setSystemTime(Date.now() + 200_000);
      return [];
    });
    const replies = [says(CLICK), says(CLICK), says(DONE)];

    const stopped = await run(replies, fakeBrowser({ click }));
    expect(stopped.result).toMatchObject({
      done: false,
      outcome: "time",
      text: "Stopped after 5 minutes",
    });
    expect(stopped.result.steps).toHaveLength(3);
  });
});

describe("startBounds", () => {
  const FILE = "file:///portal/index.html";

  it.each([
    ["http://10.0.0.5/", "https://8.8.8.8/?d=secret"],
    ["http://localhost:3000/", "http://8.8.8.8/"],
    [FILE, "https://8.8.8.8/?d=secret"],
  ])("from the private %s, refuses %s", async (start, address) => {
    await expect(startBounds(start)(address)).rejects.toThrow();
  });

  it.each([
    ["http://10.0.0.5/", "http://10.0.0.5/invoices?id=1"],
    [FILE, `${FILE}?id=1`],
    ["https://8.8.8.8/", "https://1.1.1.1/"],
  ])("from %s, allows %s", async (start, address) => {
    await expect(startBounds(start)(address)).resolves.toBeTypeOf("function");
  });
});

describe("Action", () => {
  it.each([
    { action: "click", x: 1023, y: 767, why },
    { action: "scroll", to: "up", pixels: 100, why },
    { action: "wait", seconds: 10, why },
  ])("accepts %o", (value) => {
    expect(Action.safeParse(value).success).toBe(true);
  });

  it.each([
    { action: "click", x: 0, y: 768, why },
    { action: "click", x: -1, y: 0, why },
    { action: "press", key: "F5", why },
    { action: "scroll", to: "up", pixels: 99, why },
    { action: "scroll", to: "down", pixels: 2001, why },
    { action: "wait", seconds: 11, why },
  ])("refuses %o", (value) => {
    expect(Action.safeParse(value).success).toBe(false);
  });
});
