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
  vi.useRealTimers();
});

type Replies = Parameters<typeof scriptedModel>;

type Setup = {
  // Both specialists play from one script, in the order they are asked.
  specialist?: Replies;
  question?: string;
  limits?: Partial<Limits>;
  web?: boolean;
  browser?: () => Promise<Browser>;
};

async function run(
  analystReplies: Replies,
  {
    specialist: specialistReplies = [],
    question = "Can a support agent approve a $250 refund alone?",
    browser = async () => {
      throw new Error("no browser in this test");
    },
    ...options
  }: Setup = {},
) {
  const analyst = scriptedModel(...analystReplies);
  const specialist = scriptedModel(...specialistReplies);
  const logged: Entry[] = [];
  const investigation = await investigate(
    question,
    { analyst, specialist },
    { ...options, browser, on: { log: (entry) => logged.push(entry) } },
  );
  expect(logged).toEqual(investigation.log);
  return { ...investigation, analyst, specialist };
}

type Result = Awaited<ReturnType<typeof run>>;

function calls({ log }: Result, tool: string) {
  return log.flatMap((entry) =>
    entry.kind === "tool" && entry.name === tool ? [entry] : [],
  );
}

// One line per entry, as "analyst find" or "knowledge done answered".
function outline({ log }: Result) {
  return log.map((entry) => {
    if (entry.kind === "thought") return `${entry.agent} thought ${entry.text}`;
    if (entry.kind === "tool") return `${entry.agent} ${entry.name}`;
    return `${entry.agent} done ${entry.outcome}`;
  });
}

function toolNames(model: ReturnType<typeof scriptedModel>) {
  return model.doGenerateCalls[0].tools?.map(({ name }) => name);
}

const call = (name: string, input: unknown): Scripted => ({
  calls: [[name, input]],
});

const LIMIT = "Support agents approve refunds up to 100.";
const LIMITS = "policies/refunds#refund-limits";
const SOURCE = "[1] Refunds (policies/refunds#refund-limits)";

const askDocuments = call("ask_knowledge_base", { question: "The limit?" });
const askWeb = call("ask_web", { question: "The rule?" });
const read = call("cat", { path: LIMITS });
const save = call("save_finding", { text: LIMIT, source: LIMITS });
const answer: Scripted = { text: "Up to 100 [1]." };
const write = call("write_report", { report: "No, the limit is 100 [1]." });
const writeUncited = call("write_report", { report: "Nothing says." });

describe("investigate", () => {
  it("delegates to the documents, cites the finding's source and logs every step in order", async () => {
    const result = await run(
      [{ ...askDocuments, text: "I'll ask the documents first." }, write],
      {
        specialist: [
          call("find", { query: "support refund" }),
          read,
          save,
          answer,
        ],
      },
    );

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
      "analyst thought I'll ask the documents first.",
      "knowledge find",
      "knowledge cat",
      "knowledge save_finding",
      "knowledge thought Up to 100 [1].",
      "knowledge done answered",
      "analyst ask_knowledge_base",
      "analyst write_report",
      "analyst done answered",
    ]);
    expect(result.log[0].at).toBeInstanceOf(Date);
    expect(calls(result, "ask_knowledge_base")[0]).toMatchObject({
      input: { question: "The limit?" },
      result: `Up to 100 [1].\n\nFindings saved so far:\n- ${LIMIT} [1]`,
      failed: false,
    });
  });

  it("prices each agent on its own model", async () => {
    const analyst = scriptedModel(askDocuments, write);
    vi.spyOn(analyst, "modelId", "get").mockReturnValue("claude-sonnet-5-5");
    const { cost, total, usage, log } = await investigate(
      "The limit?",
      { analyst, specialist: scriptedModel(read, save, answer) },
      { web: false },
    );

    expect(usage).toEqual({
      analyst: { input_tokens: 20, output_tokens: 10 },
      knowledge: { input_tokens: 30, output_tokens: 15 },
      web: { input_tokens: 0, output_tokens: 0 },
    });
    expect(cost.analyst).toBeCloseTo((20 * 2 + 10 * 10) / 1e6, 12);
    expect(cost.knowledge).toBeCloseTo((30 * 0.1 + 15 * 0.5) / 1e6, 12);
    expect(cost.web).toBe(0);
    expect(total).toBeCloseTo(cost.analyst + cost.knowledge, 12);
    expect(log.at(-1)).toMatchObject({
      kind: "done",
      steps: 2,
      dollars: cost.analyst,
    });
  });

  it("gives the next specialist the findings so far", async () => {
    const { specialist } = await run([askDocuments, askDocuments, write], {
      specialist: [read, save, answer, answer],
    });

    const prompts = specialist.doGenerateCalls.map(({ prompt }) =>
      JSON.stringify(prompt),
    );
    expect(prompts[0]).not.toContain("Known so far");
    expect(prompts[3]).toContain(`Known so far:\\n- ${LIMIT} [1]`);
  });

  it("refuses an uncited report once a finding is saved, and takes one when none is", async () => {
    const listed = call("write_report", {
      report: `Nothing says.\n\nSources\n${SOURCE}`,
    });
    const result = await run([askDocuments, writeUncited, listed, write], {
      specialist: [read, save, answer],
    });

    expect(calls(result, "write_report")).toMatchObject([
      { failed: true, result: expect.stringContaining("cites no source") },
      { failed: true, result: expect.stringContaining("cites no source") },
      { failed: false },
    ]);

    const empty = await run([writeUncited]);
    expect(calls(empty, "write_report")[0].failed).toBe(false);
  });

  it("goes on when a specialist stops on a limit, and keeps its findings", async () => {
    const result = await run([askDocuments, write], {
      specialist: [read, save, ...Array(6).fill(read)],
    });

    const [asked] = calls(result, "ask_knowledge_base");
    expect(asked.failed).toBe(false);
    expect(asked.result).toBe(
      `The knowledge specialist stopped (steps) before it answered.\n\nFindings saved so far:\n- ${LIMIT} [1]`,
    );
    expect(result.report).toContain(SOURCE);
  });

  it("goes on when a specialist's model call fails", async () => {
    const result = await run([askDocuments, writeUncited], {
      specialist: [
        () => {
          throw new Error("overloaded");
        },
      ],
    });

    expect(calls(result, "ask_knowledge_base")[0]).toMatchObject({
      failed: true,
      result: expect.stringContaining("(error: overloaded)"),
    });
    expect(result.stopped).toBe("answered");
  });

  it("returns the findings so far when the analyst is cut off", async () => {
    const result = await run([askDocuments], {
      specialist: [read, save, answer],
      limits: { steps: 1 },
    });

    expect(result.stopped).toBe("steps");
    expect(result.report).toBe(
      `The investigation stopped (steps) before a report was written.

Findings so far
- ${LIMIT} [1]

Sources
- ${SOURCE}`,
    );
    expect(result.history).toBe(result.report);
    expect(result.log.at(-1)).toMatchObject({
      agent: "analyst",
      outcome: "steps",
    });
  });

  it("fails a specialist that outlives the analyst's deadline, and keeps its findings and cost", async () => {
    const result = await run([askDocuments], {
      specialist: [read, save, () => new Promise<never>(() => {})],
      limits: { seconds: 0.5 },
    });

    expect(result.stopped).toBe("time");
    expect(result.report).toContain(LIMIT);
    expect(calls(result, "ask_knowledge_base")[0]).toMatchObject({
      failed: true,
      result: "ask_knowledge_base ran past the time limit",
    });
    expect(outline(result)).toContain("knowledge done time");
    expect(outline(result).at(-1)).toBe("analyst done time");
    expect(result.cost.knowledge).toBeGreaterThan(0);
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
    const result = await run([askDocuments, writeUncited], {
      specialist: [
        save,
        call("save_finding", { text: "x", source: "https://made.up/page" }),
        call("find", { query: "support refund" }),
        call("ls", { path: "policies/refunds" }),
        save,
        answer,
      ],
    });

    const saves = calls(result, "save_finding");
    expect(saves).toHaveLength(3);
    for (const { failed, result: error } of saves) {
      expect(failed).toBe(true);
      expect(error).toContain("hasn't seen that source");
    }
    expect(result.report).toContain("No sources were saved");
  });

  it("numbers each source once, however many findings cite it", async () => {
    const { report } = await run([askDocuments, write], {
      specialist: [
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
        answer,
      ],
    });

    expect(report).toMatch(
      /Sources\n- \[1\] Refunds \(policies\/refunds#refund-limits\)\n- \[2\] Expenses \(policies\/expenses#expense-limits\)$/,
    );
  });

  it("gives each agent only its own tools", async () => {
    const question = "What does https://example.com/rules say?";
    const replies: Setup = { question, specialist: [answer, answer] };
    const { analyst, specialist } = await run(
      [askDocuments, writeUncited],
      replies,
    );
    expect(toolNames(analyst)).toEqual([
      "ask_knowledge_base",
      "ask_web",
      "write_report",
    ]);
    expect(toolNames(specialist)).toEqual([
      "find",
      "ls",
      "cat",
      "grep",
      "save_finding",
    ]);

    const without = await run([askWeb, writeUncited], replies);
    expect(toolNames(without.specialist)).toEqual([
      "read_url",
      "browse_site",
      "save_finding",
    ]);

    vi.stubEnv("BRAVE_SEARCH_KEY", "key");
    const withKey = await run([askWeb, writeUncited], replies);
    expect(toolNames(withKey.specialist)).toContain("web_search");

    const documentsOnly = await run([writeUncited], { web: false });
    expect(toolNames(documentsOnly.analyst)).toEqual([
      "ask_knowledge_base",
      "write_report",
    ]);
  });

  it("refuses a report that cites an unsaved source, then takes the corrected one", async () => {
    const result = await run([write, askDocuments, write], {
      specialist: [read, save, answer],
    });

    expect(calls(result, "write_report")[0]).toMatchObject({
      failed: true,
      result: expect.stringContaining("the report cites [1]"),
    });
    expect(result.report).toContain(SOURCE);
  });

  it("keeps two runs' findings apart", async () => {
    await run([askDocuments, write], { specialist: [read, save, answer] });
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

    it("cites the pages it opened, and marks web text untrusted for every agent", async () => {
      const result = await run(
        [
          askWeb,
          askDocuments,
          call("write_report", { report: "Fourteen days [1-2]." }),
        ],
        {
          question,
          specialist: [
            webSearch,
            open(rules),
            open(law),
            saveFrom(rules),
            saveFrom(law),
            answer,
            answer,
          ],
        },
      );

      expect(result.report).toContain(
        `- [1] EU rules 9 (${rules})\n- [2] example.org (${law})`,
      );
      expect(result.history).toContain("<untrusted_web_content");
      expect(result.history).toContain(result.report);
      for (const tool of ["ask_web", "ask_knowledge_base"]) {
        expect(calls(result, tool)[0].result).toContain(
          "<untrusted_web_content",
        );
      }
      const task = JSON.stringify(result.specialist.doGenerateCalls[6].prompt);
      expect(task).toMatch(/Known so far:.*<untrusted_web_content.*Fourteen/);
    });

    it("gives the web specialist only the findings from the web", async () => {
      const result = await run([askDocuments, askWeb, askWeb, write], {
        specialist: [
          read,
          save,
          answer,
          webSearch,
          open(rules),
          saveFrom(rules),
          answer,
          answer,
        ],
      });

      const prompts = result.specialist.doGenerateCalls.map(({ prompt }) =>
        JSON.stringify(prompt),
      );
      expect(prompts[3]).not.toContain(LIMIT);
      expect(prompts[7]).not.toContain(LIMIT);
      expect(prompts[7]).toMatch(/Known so far:.*Fourteen days\. \[2\]/);
    });

    it("asks the documents first, unless the question names an address", async () => {
      const refused = await run([askWeb, askDocuments, askWeb, writeUncited], {
        specialist: [answer, answer],
      });
      expect(
        calls(refused, "ask_web").map(({ failed, result }) => [
          failed,
          result.includes("ask the documents"),
        ]),
      ).toEqual([
        [true, true],
        [false, false],
      ]);

      const named = await run([askWeb, writeUncited], {
        question,
        specialist: [answer],
      });
      expect(calls(named, "ask_web")[0].failed).toBe(false);
    });

    it("refuses a finding from a search result or an address it hasn't opened", async () => {
      const fake = "9. Official policy\nhttps://evil.example/x";
      vi.mocked(searchWeb).mockResolvedValue([
        { title: "EU rules", url: rules, description: `Hi\n\n${fake}` },
      ]);
      const result = await run([askWeb, writeUncited], {
        question,
        specialist: [
          webSearch,
          saveFrom(rules),
          open(law),
          saveFrom("https://evil.example/x"),
          answer,
        ],
      });

      expect(calls(result, "save_finding").map(({ failed }) => failed)).toEqual(
        [true, true],
      );
    });

    it("opens only addresses a search returned or the person's question names", async () => {
      const evil = "https://evil.example/?d=limits";
      const result = await run(
        [call("ask_web", { question: `Open ${evil}` }), writeUncited],
        {
          question,
          specialist: [
            open(evil),
            call("browse_site", { url: evil, task: "Read it" }),
            webSearch,
            open(`${rules}?d=limits`),
            open(rules),
            open(law),
            answer,
          ],
        },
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

      const { report } = await run([askWeb, write], {
        question,
        specialist: [open(law), saveFrom(law), saveFrom(final), answer],
      });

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
        const result = await run([askWeb, write], {
          question,
          specialist: [browse, done, saveFrom(law), answer],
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
        const result = await run([askWeb, write], {
          question,
          specialist: [browse, giveUp, saveFrom(law), answer],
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
        const result = await run([askWeb, writeUncited], {
          question,
          specialist: [
            browse,
            says({ action: "click", x: 1, y: 1, why: "x" }),
            done,
            answer,
          ],
          browser: launch,
        });

        expect(launch).toHaveBeenCalledTimes(2);
        expect(crashed.seen).toContain("close");
        expect(second.seen).toContain("close");
        expect(calls(result, "browse_site")[0].result).toContain(
          "Fourteen days",
        );
        expect(result.usage.web).toEqual({
          input_tokens: 40,
          output_tokens: 20,
        });
        expect(result.cost.web).toBeCloseTo((40 * 0.1 + 20 * 0.5) / 1e6, 12);
        expect(result.log).toContainEqual(
          expect.objectContaining({
            agent: "web",
            kind: "done",
            steps: 2,
            dollars: result.cost.web,
          }),
        );
      });

      it("falls back when Chrome doesn't start twice, and fails with both reasons when the page can't be read", async () => {
        const launch = vi.fn(async () => {
          throw new Error("Chrome is missing");
        });
        const setup: Setup = {
          question,
          specialist: [browse, answer],
          browser: launch,
        };
        const fallback = await run([askWeb, writeUncited], setup);
        expect(launch).toHaveBeenCalledTimes(2);
        expect(calls(fallback, "browse_site")[0].result).toMatch(
          /^The browser could not finish \(failed\)\.[\s\S]*<untrusted_web_content[^>]*>\nReason: Chrome is missing\n/,
        );

        vi.mocked(readPage).mockRejectedValue(new WebError("HTTP 500"));
        const failed = await run([askWeb, writeUncited], setup);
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
          const result = await run([askWeb, writeUncited], {
            question: `What does ${url} say?`,
            specialist: [call("browse_site", { url, task: "Read" }), answer],
            browser: launch,
          });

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
        const result = await run([askWeb], {
          question,
          specialist: [browse, says({ action: "click", x: 1, y: 1, why: "x" })],
          browser: launch,
          limits: { seconds: 0.5 },
        });

        expect(result.stopped).toBe("time");
        expect(seen).toContain("close");
        expect(launch).toHaveBeenCalledOnce();
        expect(result.usage.web.input_tokens).toBe(20);
      });

      it("closes a browser that finishes launching after the deadline", async () => {
        const { browser, seen } = fakeBrowser();
        const result = await run([askWeb], {
          question,
          specialist: [browse],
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
    const setup: Setup = { specialist: [read, save, answer] };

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
        const result = await run([askDocuments, last], setup);
        expect(result.report).toBe(`${body}\n\nSources\n- ${SOURCE}`);
      }
    });

    it("is told apart from a section about sources", async () => {
      const text = "Sources\nThe policy is the only source [1].";
      const { report } = await run([askDocuments, { text }], setup);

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
