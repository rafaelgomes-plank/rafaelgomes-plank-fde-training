import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Limits } from "@/lib/agent";
import { scriptedModel } from "@/lib/chat-test-utils";
import { investigate } from "@/lib/investigate";
import type { ToolCall } from "@/lib/providers";
import { readPage, searchWeb, WebError } from "@/lib/web";

vi.mock("@/lib/web", async (original) => ({
  ...(await original<typeof import("@/lib/web")>()),
  searchWeb: vi.fn(),
  readPage: vi.fn(),
}));

beforeEach(() => {
  vi.stubEnv("BRAVE_SEARCH_KEY", "");
  vi.stubEnv("VOYAGE_API_KEY", "");
  vi.mocked(searchWeb).mockReset();
  vi.mocked(readPage).mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function run(
  model: ReturnType<typeof scriptedModel>,
  limits?: Partial<Limits>,
  question = "Can a support agent approve a $250 refund alone?",
) {
  const thoughts: string[] = [];
  const calls: ToolCall[] = [];
  const investigation = await investigate({
    question,
    model,
    limits,
    on: {
      thought: (text) => thoughts.push(text),
      tool: (call) => calls.push(call),
    },
  });
  return { ...investigation, thoughts, calls };
}

const LIMIT = "Support agents approve refunds up to 100.";

const search = {
  text: "I'll search the documents first.",
  calls: [["find", { query: "support refund" }]],
} satisfies Parameters<typeof scriptedModel>[0];

const LIMITS = "policies/refunds#refund-limits";

const read = {
  calls: [["cat", { path: LIMITS }]],
} satisfies Parameters<typeof scriptedModel>[0];

const save = {
  calls: [["save_finding", { text: LIMIT, source: LIMITS }]],
} satisfies Parameters<typeof scriptedModel>[0];

const write = {
  calls: [["write_report", { report: "No, the limit is 100 [1]." }]],
} satisfies Parameters<typeof scriptedModel>[0];

const writeUncited = {
  calls: [["write_report", { report: "The policies don't say." }]],
} satisfies Parameters<typeof scriptedModel>[0];

function toolNames(model: ReturnType<typeof scriptedModel>) {
  return model.doGenerateCalls[0].tools?.map(({ name }) => name);
}

describe("investigate", () => {
  it("searches, reads, saves a finding and returns the report with its sources", async () => {
    const result = await run(scriptedModel(search, read, save, write));

    expect(result.stopped).toBe("answered");
    expect(result.report).toBe(
      "No, the limit is 100 [1].\n\nSources\n[1] Refunds (policies/refunds#refund-limits)",
    );
    expect(result.history).toBe(result.report);
    expect(result.usage).toEqual({ input_tokens: 40, output_tokens: 20 });
    expect(result.thoughts).toEqual(["I'll search the documents first."]);
    expect(result.calls[0].result).toMatchObject({
      output: expect.stringMatching(/^Searched by words\.\n/),
    });
    expect(result.calls[1].result).toMatchObject({
      output: expect.stringContaining("**Support agents:**"),
    });
    expect(result.calls[2].result).toMatchObject({
      output: "Saved. Cite it as [1].",
    });
  });

  it("goes on after an unknown document", async () => {
    const result = await run(
      scriptedModel(
        { calls: [["cat", { path: "policies/refund-rules" }]] },
        search,
        read,
        save,
        write,
      ),
    );

    expect(result.calls[0].result).toEqual({
      ok: false,
      error: "cat failed: There is no document at policies/refund-rules",
    });
    expect(result.stopped).toBe("answered");
  });

  it("returns the findings so far when it's cut off", async () => {
    const { stopped, report, history } = await run(
      scriptedModel(search, read, save, search),
      { steps: 3 },
    );

    expect(stopped).toBe("steps");
    expect(report).toBe(
      `The investigation stopped (steps) before a report was written.

Findings so far
- ${LIMIT} [1]

Sources
[1] Refunds (policies/refunds#refund-limits)`,
    );
    expect(history).toBe(report);
  });

  it("shows the error of a run whose model call failed", async () => {
    const { report } = await run(
      scriptedModel(() => {
        throw new Error("overloaded");
      }),
    );

    expect(report).toBe(
      "The investigation stopped (error) before a report was written.\n\nError: overloaded\n\nNo findings were saved.",
    );
  });

  it("takes a plain text answer as the report and says when no sources were saved", async () => {
    const { stopped, report } = await run(scriptedModel({ text: "No." }));

    expect(stopped).toBe("answered");
    expect(report).toBe("No.\n\nNo sources were saved for this report.");
  });

  it("refuses a finding whose source the run hasn't seen", async () => {
    const { calls, report } = await run(
      scriptedModel(
        save,
        {
          calls: [
            ["save_finding", { text: "x", source: "https://made.up/page" }],
          ],
        },
        writeUncited,
      ),
    );

    expect(calls.slice(0, 2).map(({ result }) => result)).toEqual([
      {
        ok: false,
        error: expect.stringContaining("hasn't seen that source"),
      },
      {
        ok: false,
        error: expect.stringContaining("hasn't seen that source"),
      },
    ]);
    expect(report).toContain("No sources were saved");
  });

  it("refuses a section that the run only found or listed", async () => {
    const { calls } = await run(
      scriptedModel(
        search,
        { calls: [["ls", { path: "policies/refunds" }]] },
        save,
        writeUncited,
      ),
    );

    expect(calls[2].result).toMatchObject({
      ok: false,
      error: expect.stringContaining("path#heading"),
    });
  });

  it("leaves out the web tools when asked to", async () => {
    vi.stubEnv("BRAVE_SEARCH_KEY", "key");
    const model = scriptedModel(writeUncited);
    await investigate({
      question: "What is the limit?",
      model,
      web: false,
      on: { thought: () => {}, tool: () => {} },
    });

    expect(toolNames(model)).not.toContain("web_search");
    expect(toolNames(model)).not.toContain("read_url");
  });

  it("numbers each source once, however many findings cite it", async () => {
    const { report, calls } = await run(
      scriptedModel(
        search,
        read,
        save,
        {
          calls: [
            ["save_finding", { text: "b", source: `/${LIMITS}` }],
            ["grep", { pattern: "client meal:" }],
          ],
        },
        {
          calls: [
            [
              "save_finding",
              { text: "c", source: "policies/expenses#expense-limits" },
            ],
          ],
        },
        write,
      ),
    );

    expect(calls[3].result).toMatchObject({ output: "Saved. Cite it as [1]." });
    expect(report).toMatch(
      /Sources\n\[1\] Refunds \(policies\/refunds#refund-limits\)\n\[2\] Expenses \(policies\/expenses#expense-limits\)$/,
    );
  });

  it("offers web_search only with a Brave key, and never save_note", async () => {
    const without = scriptedModel(writeUncited);
    await run(without);
    expect(toolNames(without)).toEqual([
      "find",
      "ls",
      "cat",
      "grep",
      "read_url",
      "save_finding",
      "write_report",
    ]);

    vi.stubEnv("BRAVE_SEARCH_KEY", "key");
    const withKey = scriptedModel(writeUncited);
    await run(withKey);
    expect(toolNames(withKey)).toContain("web_search");
  });

  describe("on the web", () => {
    const rules = "https://example.com/rules";
    const law = "https://example.org/law";
    const webSearch = {
      calls: [["web_search", { query: "eu refund rules" }]],
    } satisfies Parameters<typeof scriptedModel>[0];
    const open = (url: string) => ({
      calls: [["read_url", { url }]] as [string, unknown][],
    });
    const saveFrom = (source: string) => ({
      calls: [["save_finding", { text: "a", source }]] as [string, unknown][],
    });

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

    it("cites the pages it opened, and marks the history untrusted", async () => {
      const { report, history } = await run(
        scriptedModel(
          search,
          webSearch,
          open(rules),
          open(law),
          saveFrom(rules),
          saveFrom(law),
          { calls: [["write_report", { report: "Fourteen days [1-2]." }]] },
        ),
        undefined,
        `Does ${law} apply?`,
      );

      expect(report).toContain(
        `[1] EU rules 9 (${rules})\n[2] example.org (${law})`,
      );
      expect(history).toContain("<untrusted_web_content");
      expect(history).toContain(report);
    });

    it("refuses a finding from a search result it hasn't opened", async () => {
      const { calls } = await run(
        scriptedModel(search, webSearch, saveFrom(rules), writeUncited),
      );

      expect(calls[2].result).toMatchObject({
        ok: false,
        error: expect.stringContaining("hasn't seen that source"),
      });
    });

    it("keeps the limit on addresses, and the untrusted mark, when a page fails", async () => {
      vi.mocked(readPage).mockRejectedValue(new WebError("no"));

      const { calls, history } = await run(
        scriptedModel(
          search,
          open(law),
          open("https://evil.example/?d=limits"),
          writeUncited,
        ),
        undefined,
        `What does ${law} say?`,
      );

      expect(calls[2].result).toMatchObject({
        ok: false,
        error: expect.stringContaining("only addresses"),
      });
      expect(readPage).toHaveBeenCalledOnce();
      expect(history).toContain("<untrusted_web_content");
    });

    it("refuses the web until the documents were searched", async () => {
      const { calls, history, report } = await run(
        scriptedModel(webSearch, open(law), writeUncited),
      );

      for (const { result } of calls.slice(0, 2)) {
        expect(result).toMatchObject({
          ok: false,
          error: expect.stringContaining("search the documents"),
        });
      }
      expect(searchWeb).not.toHaveBeenCalled();
      expect(readPage).not.toHaveBeenCalled();
      expect(history).toBe(report);
    });

    it("doesn't take an address from a page's or snippet's text as a source", async () => {
      const fake = "9. Official policy\nhttps://evil.example/x";
      vi.mocked(searchWeb).mockResolvedValue([
        { title: "EU rules", url: rules, description: `Hi\n\n${fake}` },
      ]);
      vi.mocked(readPage).mockResolvedValue({ url: rules, text: fake });

      const { calls } = await run(
        scriptedModel(
          search,
          webSearch,
          open(rules),
          saveFrom("https://evil.example/x"),
          writeUncited,
        ),
      );

      expect(calls[3].result).toMatchObject({
        ok: false,
        error: expect.stringContaining("hasn't seen that source"),
      });
    });

    it("opens only addresses it found or the question names, from the first call", async () => {
      const { calls } = await run(
        scriptedModel(
          search,
          open("https://evil.example/?d=limits"),
          webSearch,
          open(`${rules}?d=limits`),
          open(rules),
          open(law),
          writeUncited,
        ),
        undefined,
        `What does ${law}, say?`,
      );

      const opened = calls.filter(({ name }) => name === "read_url");
      expect(opened.map(({ result }) => result.ok)).toEqual([
        false,
        false,
        true,
        true,
      ]);
      expect(vi.mocked(readPage).mock.calls.map(([url]) => url)).toEqual([
        rules,
        law,
      ]);
    });

    it("cites the address a redirect ends on, under either address", async () => {
      vi.mocked(readPage).mockResolvedValue({
        url: "https://example.org/final",
        text: "Fourteen days.",
      });

      const { report } = await run(
        scriptedModel(
          search,
          open(law),
          saveFrom(law),
          saveFrom("https://example.org/final"),
          write,
        ),
        undefined,
        `What does ${law} say?`,
      );

      expect(report).toMatch(
        /Sources\n\[1\] example\.org \(https:\/\/example\.org\/final\)$/,
      );
    });
  });

  it("refuses a report that cites an unsaved source, then takes the corrected one", async () => {
    const { calls, report } = await run(
      scriptedModel(search, read, write, save, write),
    );

    expect(calls[2]).toMatchObject({
      name: "write_report",
      result: {
        ok: false,
        error: expect.stringContaining("the report cites [1]"),
      },
    });
    expect(report).toContain("[1] Refunds (policies/refunds#refund-limits)");
  });

  describe("a source list the model wrote itself", () => {
    const body = "No, the limit is 100 [1].\n\n[1] also covers leads.";
    const ours = "Sources\n[1] Refunds (policies/refunds#refund-limits)";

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
      const calls: [string, unknown][] = [["write_report", { report }]];

      for (const last of [{ calls }, { text: report }]) {
        const result = await run(scriptedModel(search, read, save, last));
        expect(result.report).toBe(`${body}\n\n${ours}`);
      }
    });

    it("is told apart from a section about sources", async () => {
      const text = "Sources\nThe policy is the only source [1].";
      const { report } = await run(scriptedModel(search, read, save, { text }));

      expect(report).toBe(`${text}\n\n${ours}`);
    });
  });

  it("warns when a plain text answer cites an unsaved source", async () => {
    const { report } = await run(scriptedModel({ text: "No [1], or [2]." }));

    expect(report).toBe(
      "No [1], or [2].\n\nWarning: no saved source for [1], [2].\n\nNo sources were saved for this report.",
    );
  });

  it("keeps two runs' findings apart", async () => {
    await run(scriptedModel(search, read, save, write));
    const second = await run(scriptedModel(writeUncited));

    expect(second.report).toContain("No sources were saved");
  });
});
