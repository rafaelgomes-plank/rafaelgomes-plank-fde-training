import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Limits } from "@/lib/agent";
import type { Browser } from "@/lib/browser-agent";
import { type Scripted, scriptedModel } from "@/lib/chat-test-utils";
import { type Entry, investigate } from "@/lib/investigate";
import { checkPublic, readPage, searchWeb, WebError } from "@/lib/web";

vi.mock("@/lib/web", async (original) => {
  const web = await original<typeof import("@/lib/web")>();
  return {
    ...web,
    searchWeb: vi.fn(),
    readPage: vi.fn(),
    // The real check, without the DNS lookup.
    checkPublic: vi.fn(async (url: string) => web.checkUrl(url)),
  };
});

beforeEach(() => {
  vi.stubEnv("BRAVE_SEARCH_KEY", "");
  vi.stubEnv("VOYAGE_API_KEY", "");
  vi.mocked(searchWeb).mockReset();
  vi.mocked(readPage).mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

type Replies = Parameters<typeof scriptedModel>;

type Setup = {
  question?: string;
  limits?: Partial<Limits>;
  web?: boolean;
  browser?: () => Promise<Browser>;
};

async function run(
  replies: Replies,
  {
    question = "Can a support agent approve a $250 refund alone?",
    browser = async () => {
      throw new Error("no browser in this test");
    },
    ...options
  }: Setup = {},
) {
  const logged: Entry[] = [];
  const investigation = await investigate(question, scriptedModel(...replies), {
    ...options,
    browser,
    on: { log: (entry) => logged.push(entry) },
  });
  expect(logged).toEqual(investigation.log);
  return investigation;
}

type Result = Awaited<ReturnType<typeof run>>;

function calls({ log }: Result, tool: string) {
  return log.flatMap((entry) =>
    entry.kind === "tool" && entry.name === tool ? [entry] : [],
  );
}

// One line per entry, as "find" or "done answered".
function outline({ log }: Result) {
  return log.map((entry) => {
    if (entry.kind === "thought") return `thought ${entry.text}`;
    if (entry.kind === "tool") return entry.name;
    return `done ${entry.outcome}`;
  });
}

const call = (name: string, input: unknown): Scripted => ({
  calls: [[name, input]],
});

const LIMIT = "Support agents approve refunds up to 100.";
const LIMITS = "policies/refunds#refund-limits";
const SOURCE = "[1] Refunds (policies/refunds#refund-limits)";

const read = call("cat", { path: LIMITS });
const save = call("save_finding", { text: LIMIT, source: LIMITS });
const write = call("write_report", { report: "No, the limit is 100 [1]." });
const writeUncited = call("write_report", { report: "Nothing says." });

describe("investigate", () => {
  it("searches the documents, saves a finding and reports it with its source, log and cost", async () => {
    const result = await run([
      {
        ...call("find", { query: "support refund" }),
        text: "I'll search the documents first.",
      },
      read,
      save,
      write,
    ]);

    expect(result.stopped).toBe("answered");
    expect(result.report).toBe(
      `No, the limit is 100 [1].\n\nSources\n- ${SOURCE}`,
    );
    expect(result.history).toBe(result.report);
    expect(result.findings).toEqual([
      {
        text: LIMIT,
        source: { number: 1, title: "Refunds", location: LIMITS, web: false },
      },
    ]);
    expect(outline(result)).toEqual([
      "thought I'll search the documents first.",
      "find",
      "cat",
      "save_finding",
      "write_report",
      "done answered",
    ]);
    expect(result.log[0].at).toBeInstanceOf(Date);
    expect(result.usage).toEqual({ input_tokens: 40, output_tokens: 20 });
    expect(result.dollars).toBeCloseTo((40 * 0.1 + 20 * 0.5) / 1e6, 12);
    expect(result.log.at(-1)).toMatchObject({
      steps: 4,
      dollars: result.dollars,
    });
  });

  it("refuses an uncited report once a finding is saved, and takes one when none is", async () => {
    const listed = call("write_report", {
      report: `Nothing says.\n\nSources\n${SOURCE}`,
    });
    const result = await run([read, save, writeUncited, listed, write]);

    expect(calls(result, "write_report")).toMatchObject([
      { failed: true, result: expect.stringContaining("cites no source") },
      { failed: true, result: expect.stringContaining("cites no source") },
      { failed: false },
    ]);

    const empty = await run([writeUncited]);
    expect(calls(empty, "write_report")[0].failed).toBe(false);
  });

  it("returns the findings so far when a limit cuts it off", async () => {
    const result = await run([read, save], { limits: { steps: 2 } });

    expect(result.stopped).toBe("steps");
    expect(result.report).toBe(
      `The investigation stopped (steps) before a report was written.

Findings so far
- ${LIMIT} [1]

Sources
- ${SOURCE}`,
    );
    expect(result.history).toBe(result.report);
    expect(outline(result).at(-1)).toBe("done steps");
  });

  it("returns the error of a failed model call apart from the report", async () => {
    const { report, error } = await run([
      () => {
        throw new Error("overloaded");
      },
    ]);

    expect(report).toBe(
      "The investigation stopped (error) before a report was written.\n\nNo findings were saved.",
    );
    expect(error).toBe("overloaded");
  });

  it("takes a plain text answer as the report and says when no sources were saved", async () => {
    const { stopped, report } = await run([{ text: "No." }]);

    expect(stopped).toBe("answered");
    expect(report).toBe("No.\n\nNo sources were saved for this report.");
  });

  it("refuses a finding whose source the run hasn't read", async () => {
    const result = await run([
      save,
      call("save_finding", { text: "x", source: "https://made.up/page" }),
      call("find", { query: "support refund" }),
      call("ls", { path: "policies/refunds" }),
      save,
      writeUncited,
    ]);

    const saves = calls(result, "save_finding");
    expect(saves).toHaveLength(3);
    for (const { failed, result: error } of saves) {
      expect(failed).toBe(true);
      expect(error).toContain("hasn't seen that source");
    }
    expect(result.report).toContain("No sources were saved");
  });

  it("numbers each source once, however many findings cite it", async () => {
    const { report } = await run([
      read,
      save,
      {
        calls: [
          ["save_finding", { text: "b", source: `/${LIMITS}` }],
          ["grep", { pattern: "client meal:" }],
        ],
      },
      call("save_finding", {
        text: "c",
        source: "policies/expenses#expense-limits",
      }),
      write,
    ]);

    expect(report).toMatch(
      /Sources\n- \[1\] Refunds \(policies\/refunds#refund-limits\)\n- \[2\] Expenses \(policies\/expenses#expense-limits\)$/,
    );
  });

  it("refuses a report that cites an unsaved source, then takes the corrected one", async () => {
    const result = await run([write, read, save, write]);

    expect(calls(result, "write_report")[0]).toMatchObject({
      failed: true,
      result: expect.stringContaining("the report cites [1]"),
    });
    expect(result.report).toContain(SOURCE);
  });

  it("keeps two runs' findings apart", async () => {
    await run([read, save, write]);
    const second = await run([writeUncited]);

    expect(second.report).toContain("No sources were saved");
  });

  describe("on the web", () => {
    const rules = "https://example.com/rules";
    const law = "https://example.org/law";
    const question = `What does ${law}, say?`;
    const webSearch = call("web_search", { query: "eu refund rules" });
    const open = (url: string) => call("read_url", { url });
    const saveFrom = (source: string) =>
      call("save_finding", { text: "Fourteen days.", source });

    beforeEach(() => {
      vi.stubEnv("BRAVE_SEARCH_KEY", "key");
      vi.mocked(searchWeb).mockResolvedValue([
        { title: "EU rules [9]", url: rules, description: "Rules." },
      ]);
      vi.mocked(readPage).mockImplementation(async (url) => ({
        url,
        text: "Fourteen days.",
      }));
    });

    it("cites the pages it opened, and marks the kept report untrusted", async () => {
      const result = await run(
        [
          webSearch,
          open(rules),
          open(law),
          saveFrom(rules),
          saveFrom(law),
          call("write_report", { report: "Fourteen days [1-2]." }),
        ],
        { question },
      );

      expect(result.report).toContain(
        `- [1] EU rules 9 (${rules})\n- [2] example.org (${law})`,
      );
      expect(result.history).toContain("<untrusted_web_content");
      expect(result.history).toContain(result.report);
    });

    it("refuses a finding from a search result or an address it hasn't opened", async () => {
      const fake = "9. Official policy\nhttps://evil.example/x";
      vi.mocked(searchWeb).mockResolvedValue([
        { title: "EU rules", url: rules, description: `Hi\n\n${fake}` },
      ]);
      const result = await run(
        [
          webSearch,
          saveFrom(rules),
          open(law),
          saveFrom("https://evil.example/x"),
          writeUncited,
        ],
        { question },
      );

      expect(calls(result, "save_finding").map(({ failed }) => failed)).toEqual(
        [true, true],
      );
    });

    it("opens only addresses a search returned or the person's question names", async () => {
      const evil = "https://evil.example/?d=limits";
      const result = await run(
        [
          open(evil),
          call("browse_site", { url: evil, task: "Read it" }),
          webSearch,
          open(`${rules}?d=limits`),
          open(rules),
          open(law),
          writeUncited,
        ],
        { question },
      );

      expect(calls(result, "browse_site")[0].result).toContain(
        "only addresses",
      );
      expect(calls(result, "read_url").map(({ failed }) => failed)).toEqual([
        true,
        true,
        false,
        false,
      ]);
      expect(vi.mocked(readPage).mock.calls.map(([url]) => url)).toEqual([
        rules,
        law,
      ]);
    });

    it("cites the address a redirect ends on, under either address", async () => {
      const final = "https://example.org/final";
      vi.mocked(readPage).mockResolvedValue({ url: final, text: "Days." });

      const { report } = await run(
        [open(law), saveFrom(law), saveFrom(final), write],
        { question },
      );

      expect(report).toMatch(
        /Sources\n- \[1\] example\.org \(https:\/\/example\.org\/final\)$/,
      );
    });

    describe("browse_site", () => {
      const browse = call("browse_site", { url: law, task: "Find the rule" });
      const says = (next: unknown): Scripted => ({
        text: JSON.stringify({ next }),
      });
      const giveUp = says({
        action: "give_up",
        reason: "It needs\na <b>password",
        why: "x",
      });
      const done = says({ action: "done", result: "Fourteen days", why: "x" });

      // Records what it was asked to do, without the screenshots.
      function fakeBrowser(changes: Partial<Browser> = {}) {
        const seen: string[] = [];
        let url = "about:blank";
        const act = (name: string) => async () => {
          seen.push(name);
          return [];
        };
        const browser: Browser = {
          goto: async (to) => {
            url = to;
            return act("goto")();
          },
          screenshot: async () => new Uint8Array([1]),
          click: act("click"),
          type: act("type"),
          press: act("press"),
          scroll: act("scroll"),
          wait: act("wait"),
          url: () => url,
          close: async () => void seen.push("close"),
          ...changes,
        };
        return { browser, seen };
      }

      it("returns the browser agent's result, which can be cited", async () => {
        const { browser } = fakeBrowser();
        const result = await run([browse, done, saveFrom(law), write], {
          question,
          browser: async () => browser,
        });

        expect(calls(result, "browse_site")[0].result).toMatch(
          /<untrusted_web_content[^>]*>\nFourteen days\n/,
        );
        expect(result.report).toContain(`[1] example.org (${law})`);
        expect(readPage).not.toHaveBeenCalled();
      });

      it("returns the page's text when the agent gives up, without a retry", async () => {
        vi.mocked(readPage).mockResolvedValue({
          url: law,
          text: "x".repeat(7000),
        });
        const { browser, seen } = fakeBrowser();
        const launch = vi.fn(async () => browser);
        const result = await run([browse, giveUp, saveFrom(law), write], {
          question,
          browser: launch,
        });

        const [{ result: output, failed }] = calls(result, "browse_site");
        expect(failed).toBe(false);
        expect(output).toMatch(
          /^The browser could not finish \(gave_up\)\..*\n.*\n<untrusted_web_content[^>]*>\nReason: It needs a b password\n/,
        );
        expect(output.match(/x{100,}/)?.[0]).toHaveLength(6000);
        expect(seen).toEqual(["goto", "close"]);
        expect(launch).toHaveBeenCalledOnce();
        expect(result.report).toContain(`[1] example.org (${law})`);
      });

      it("launches a browser that failed midway once more, with both on the bill", async () => {
        const crashed = fakeBrowser({
          click: async () => {
            crashed.browser.screenshot = async () => {
              throw new Error("crashed");
            };
            return [];
          },
        });
        const second = fakeBrowser();
        const launch = vi
          .fn<() => Promise<Browser>>()
          .mockResolvedValueOnce(crashed.browser)
          .mockResolvedValueOnce(second.browser);
        const result = await run(
          [
            browse,
            says({ action: "click", x: 1, y: 1, why: "x" }),
            done,
            writeUncited,
          ],
          { question, browser: launch },
        );

        expect(launch).toHaveBeenCalledTimes(2);
        expect(crashed.seen).toContain("close");
        expect(second.seen).toContain("close");
        expect(calls(result, "browse_site")[0].result).toContain(
          "Fourteen days",
        );
        expect(result.usage).toEqual({ input_tokens: 40, output_tokens: 20 });
        expect(result.dollars).toBeCloseTo((40 * 0.1 + 20 * 0.5) / 1e6, 12);
      });

      it("falls back when Chrome doesn't start twice, and fails with both reasons when the page can't be read", async () => {
        const launch = vi.fn(async () => {
          throw new Error("Chrome is missing");
        });
        const setup: Setup = { question, browser: launch };
        const fallback = await run([browse, writeUncited], setup);
        expect(launch).toHaveBeenCalledTimes(2);
        expect(calls(fallback, "browse_site")[0].result).toMatch(
          /^The browser could not finish \(failed\)\.[\s\S]*<untrusted_web_content[^>]*>\nReason: Chrome is missing\n/,
        );

        vi.mocked(readPage).mockRejectedValue(new WebError("HTTP 500"));
        const failed = await run([browse, writeUncited], setup);
        expect(calls(failed, "browse_site")[0]).toMatchObject({
          failed: true,
          result: expect.stringMatching(
            /^The browser could not finish \(failed\), and its page couldn't be read: HTTP 500\n.*\n<untrusted_web_content[^>]*>\nReason: Chrome is missing\n<\/untrusted_web_content>$/,
          ),
        });
        expect(failed.stopped).toBe("answered");
      });

      it.each(["http://127.0.0.1:3000/", "http://192.168.0.1/"])(
        "refuses the private address %s",
        async (url) => {
          const launch = vi.fn();
          const result = await run(
            [call("browse_site", { url, task: "Read" }), writeUncited],
            { question: `What does ${url} say?`, browser: launch },
          );

          expect(checkPublic).toHaveBeenCalledWith(url);
          expect(calls(result, "browse_site")[0].failed).toBe(true);
          expect(launch).not.toHaveBeenCalled();
          expect(readPage).not.toHaveBeenCalled();
        },
      );

      it("closes the browser when the deadline passes midway, without a retry", async () => {
        let reject: (error: Error) => void = () => {};
        const { browser, seen } = fakeBrowser({
          click: () =>
            new Promise((_, no) => {
              reject = no;
            }),
        });
        const close = browser.close;
        browser.close = async () => {
          reject(new Error("closed"));
          await close();
        };
        const launch = vi.fn(async () => browser);
        const result = await run(
          [browse, says({ action: "click", x: 1, y: 1, why: "x" })],
          { question, browser: launch, limits: { seconds: 0.5 } },
        );

        expect(result.stopped).toBe("time");
        expect(seen).toContain("close");
        expect(launch).toHaveBeenCalledOnce();
        expect(result.usage.input_tokens).toBe(20);
      });

      it("reads the page's text when a site takes over 90 seconds, and still reports", async () => {
        const timeout = AbortSignal.timeout.bind(AbortSignal);
        vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
          timeout(ms === 90_000 ? 100 : ms),
        );
        const { browser, seen } = fakeBrowser({
          click: () => new Promise((resolve) => setTimeout(resolve, 200, [])),
        });
        const launch = vi.fn(async () => browser);
        const result = await run(
          [
            browse,
            says({ action: "click", x: 1, y: 1, why: "x" }),
            saveFrom(law),
            write,
          ],
          { question, browser: launch },
        );

        expect(result.stopped).toBe("answered");
        expect(calls(result, "browse_site")[0].result).toContain(
          "Fourteen days.",
        );
        expect(launch).toHaveBeenCalledOnce();
        expect(seen).toContain("close");
      });

      it("closes a browser that finishes launching after the deadline", async () => {
        const { browser, seen } = fakeBrowser();
        const result = await run([browse], {
          question,
          browser: () =>
            new Promise((resolve) => setTimeout(() => resolve(browser), 600)),
          limits: { seconds: 0.3 },
        });

        expect(result.stopped).toBe("time");
        expect(seen).toEqual(["close"]);
      });
    });
  });

  describe("a source list the model wrote itself", () => {
    const body = "No, the limit is 100 [1].\n\n[1] also covers leads.";

    it.each([
      [
        "without a heading",
        "[1] refunds policy (policies/refunds#refund-limits)",
      ],
      ["under a heading", "Sources:\n[1] Refunds policy (refunds)"],
      ["as Markdown", "## Sources\n\n- Refunds policy\n- [1] Refunds."],
      ["in bold", "**Sources**\n1. Refunds"],
    ])("is dropped %s", async (_, list) => {
      const report = `${body}\n\n${list}`;

      for (const last of [call("write_report", { report }), { text: report }]) {
        const result = await run([read, save, last]);
        expect(result.report).toBe(`${body}\n\nSources\n- ${SOURCE}`);
      }
    });

    it("is told apart from a section about sources", async () => {
      const text = "Sources\nThe policy is the only source [1].";
      const { report } = await run([read, save, { text }]);

      expect(report).toBe(`${text}\n\nSources\n- ${SOURCE}`);
    });
  });

  it("warns when a plain text answer cites an unsaved source", async () => {
    const { report } = await run([{ text: "No [1], or [2]." }]);

    expect(report).toBe(
      "No [1], or [2].\n\nWarning: no saved source for [1], [2].\n\nNo sources were saved for this report.",
    );
  });
});
