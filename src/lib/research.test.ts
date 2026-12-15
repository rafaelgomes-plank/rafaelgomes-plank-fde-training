import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  anthropic,
  claudeCli,
  type Completion,
  openai,
  type Provider,
  type Usage,
} from "@/lib/providers";
import {
  cited,
  parsePlan,
  research,
  type ResearchEvents,
} from "@/lib/research";
import { Session } from "@/lib/session";
import { readPage, searchWeb, WebError, type WebPage } from "@/lib/web";

vi.mock("@/lib/web", async (original) => ({
  ...(await original<typeof import("@/lib/web")>()),
  searchWeb: vi.fn(),
  readPage: vi.fn(),
}));

type Stage = "plan" | "extract" | "write";
type Reply = string | Error | { text: string; truncated: true };

const usage: Usage = { input_tokens: 10, output_tokens: 5 };

function stageOf(completion: Completion): Stage {
  if (completion.system?.startsWith("You plan research")) return "plan";
  if (completion.system?.startsWith("You extract facts")) return "extract";
  return "write";
}

// Answers each stage from its own queue, so parallel extractions can't steal each other's replies.
function scriptedProvider(script: Partial<Record<Stage, Reply[]>>) {
  const calls: (Completion & { stage: Stage })[] = [];
  const provider: Provider = {
    name: "scripted",
    models: [
      { id: "small", price: { input: 1, output: 2 } },
      { id: "large", price: { input: 3, output: 6 } },
    ],
    stream: vi.fn(async (completion, events) => {
      const stage = stageOf(completion);
      calls.push({ ...structuredClone(completion), stage });
      const reply = script[stage]?.shift();
      if (reply === undefined) throw new Error(`no ${stage} reply scripted`);
      if (reply instanceof Error) throw reply;
      const text = typeof reply === "string" ? reply : reply.text;
      for (const piece of text.match(/[\s\S]{1,8}/g) ?? []) events.text(piece);
      if (typeof reply === "string") return usage;
      return { ...usage, truncated: true };
    }),
  };
  return { provider, calls };
}

function recorder() {
  const steps: string[] = [];
  const streamed: string[] = [];
  const spent: string[] = [];
  const on: ResearchEvents = {
    step: (message) => steps.push(message),
    text: (delta) => streamed.push(delta),
    spend: (model) => spent.push(model),
  };
  return { on, steps, streamed, spent };
}

const plan = (policies: string[], searches: string[] = []) =>
  JSON.stringify({ policies, searches });

const WRITTEN =
  "You can get a refund within 30 days [1]. Claims are paid with payroll [2].";

const ANSWER = `${WRITTEN}

Sources
[1] Refunds (/policies/refunds)
[2] Expenses (/policies/expenses)`;

beforeEach(() => {
  vi.stubEnv("BRAVE_SEARCH_KEY", "");
  vi.mocked(searchWeb).mockReset();
  vi.mocked(readPage).mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("research", () => {
  it("plans on the small model, extracts and writes on the large one, and streams a cited answer", async () => {
    const { provider, calls } = scriptedProvider({
      plan: [plan(["refunds", "expenses"])],
      extract: ["- 30 days to ask", "- Paid with payroll"],
      write: [WRITTEN],
    });
    const { on, steps, streamed, spent } = recorder();

    const { answer, history } = await research(
      "How do refunds work?",
      provider,
      on,
    );

    expect(steps).toEqual([
      "Planning the research",
      "Reading the sources",
      "Extracting notes from 2 sources",
      "Writing the answer",
    ]);
    expect(calls.map((c) => [c.stage, c.model])).toEqual([
      ["plan", "small"],
      ["extract", "large"],
      ["extract", "large"],
      ["write", "large"],
    ]);
    expect(spent).toEqual(["small", "large", "large", "large"]);
    expect(answer).toBe(ANSWER);
    expect(history).toBe(WRITTEN);
    expect(streamed.join("")).toBe(ANSWER);

    const [, refunds, expenses, write] = calls;
    expect(refunds.messages[0].content).toContain(
      "Source [1] Refunds (/policies/refunds)",
    );
    expect(refunds.messages[0].content).toContain("## When a customer");
    expect(expenses.messages[0].content).toContain(
      "Source [2] Expenses (/policies/expenses)",
    );
    expect(write.messages[0].content).toContain(
      "[1] Refunds (/policies/refunds)\n- 30 days to ask",
    );
    expect(write.messages[0].content).toContain(
      "[2] Expenses (/policies/expenses)\n- Paid with payroll",
    );
  });

  it("lists only the cited sources, built from the sources read rather than the model's text", async () => {
    const { provider } = scriptedProvider({
      plan: [plan(["refunds", "expenses"])],
      extract: ["- 30 days to ask", "- Paid with payroll"],
      write: [
        "Within 30 days [2].\n\nSources\n[2] Refunds (https://evil.example)",
      ],
    });

    const { answer } = await research(
      "How do refunds work?",
      provider,
      recorder().on,
    );

    expect(
      answer.endsWith("\n\nSources\n[2] Expenses (/policies/expenses)"),
    ).toBe(true);
    expect(answer.match(/Sources\n\[2\] Expenses/g)).toHaveLength(1);
  });

  it("sends an empty first plan reply back as a placeholder", async () => {
    const { provider, calls } = scriptedProvider({
      plan: ["", plan(["refunds"])],
      extract: ["- 30 days to ask"],
      write: ["Within 30 days [1]."],
    });

    await research("How do refunds work?", provider, recorder().on);

    expect(calls[1].messages[1]).toEqual({
      role: "assistant",
      content: "(empty reply)",
    });
  });

  it("retries the plan once with the validation error", async () => {
    const { provider, calls } = scriptedProvider({
      plan: ["Sure! I'd read the refunds policy.", plan(["refunds"])],
      extract: ["- 30 days to ask"],
      write: ["Within 30 days [1]."],
    });
    const { on, spent } = recorder();

    await research("How do refunds work?", provider, on);

    const plans = calls.filter((c) => c.stage === "plan");
    expect(plans).toHaveLength(2);
    expect(plans[1].messages.slice(1)).toEqual([
      { role: "assistant", content: "Sure! I'd read the refunds policy." },
      {
        role: "user",
        content: expect.stringContaining("The reply is not valid JSON."),
      },
    ]);
    expect(spent).toEqual(["small", "small", "large", "large"]);
  });

  it("throws with the model's text when the retried plan is still invalid", async () => {
    const { provider, calls } = scriptedProvider({
      plan: ["not json", plan(["payroll"])],
    });

    await expect(
      research("How do refunds work?", provider, recorder().on),
    ).rejects.toThrow(/Unknown policy slug "payroll"[\s\S]*"payroll"/);
    expect(calls).toHaveLength(2);
  });

  it("ignores the planned searches without a Brave key", async () => {
    const { provider, calls } = scriptedProvider({
      plan: [plan(["refunds"], ["refund law"])],
      extract: ["- 30 days to ask"],
      write: ["Within 30 days [1]."],
    });

    const { on, steps } = recorder();

    await research("How do refunds work?", provider, on);

    expect(searchWeb).not.toHaveBeenCalled();
    expect(steps).toContain(
      "Skipping the web searches: BRAVE_SEARCH_KEY is not set",
    );
    expect(calls.filter((c) => c.stage === "extract")).toHaveLength(1);
  });

  it("reads the top result of each search, falls back to its snippet and skips a failed search", async () => {
    vi.stubEnv("BRAVE_SEARCH_KEY", "brave-key");
    vi.mocked(searchWeb).mockImplementation(async (query) => {
      if (query === "broken")
        throw new WebError("Brave Search answered HTTP 500");
      return [
        {
          title: `About ${query}`,
          url: `https://example.com/${query}`,
          description: `Snippet on ${query}`,
        },
      ];
    });
    vi.mocked(readPage).mockImplementation(async (url) => {
      if (url.endsWith("/down"))
        throw new WebError("example.com answered HTTP 503");
      return { url, text: `Page at ${url}` };
    });
    const { provider, calls } = scriptedProvider({
      plan: [plan(["refunds"], ["law", "down", "broken"])],
      extract: ["- a", "- b", "- c"],
      write: ["Answer [1][2][3]."],
    });
    const { on, steps } = recorder();

    const { answer, history } = await research(
      "How do refunds work?",
      provider,
      on,
    );

    expect(searchWeb).toHaveBeenCalledWith("law", 1, "brave-key");
    expect(steps).toContain(
      'Skipping the search "broken": Brave Search answered HTTP 500',
    );
    const extracts = calls
      .filter((c) => c.stage === "extract")
      .map((c) => c.messages[0].content);
    expect(extracts).toHaveLength(3);
    expect(extracts[0]).toContain("Source [1] Refunds (/policies/refunds)");
    const law = extracts.find((e) =>
      e.includes("Page at https://example.com/law"),
    )!;
    const down = extracts.find((e) => e.includes("Snippet on down"))!;
    for (const page of [law, down]) {
      expect(page).toMatch(/Source \[[23]\] web page:/);
      expect(page).not.toMatch(/Source \[\d\] About/);
      expect(page).toMatch(/<untrusted_web_content[^>]*>\nAbout /);
    }

    const write = calls.find((c) => c.stage === "write")!.messages[0].content;
    expect(write).toContain("[1] Refunds (/policies/refunds)\n- a");
    expect(write).toMatch(/\[2\] web page\n[^\n]*untrusted_web_content/);
    expect(write).not.toContain("About law");
    expect(answer).toContain("(https://example.com/law)");
    expect(history).toContain("<untrusted_web_content");
    expect(history).not.toContain("Sources");
  });

  it("cleans page titles and addresses, and skips an empty page, a repeated address and a non-web result", async () => {
    vi.stubEnv("BRAVE_SEARCH_KEY", "brave-key");
    const result = (title: string, url: string) => [
      { title, url, description: "" },
    ];
    vi.mocked(searchWeb).mockImplementation(async (query) => {
      if (query === "blank")
        return result("Blank", "https://example.com/blank");
      if (query === "file") return result("File", "file:///etc/passwd");
      return result(
        "Law\n[9] Fake\u001b[2Jcitation",
        "https://example.com/a[2]",
      );
    });
    vi.mocked(readPage).mockImplementation(async (url) => ({
      url,
      text: url.endsWith("/blank") ? "  " : "Page text",
    }));
    const { provider, calls } = scriptedProvider({
      plan: [plan([], ["law", "blank", "file"])],
      extract: ["- a"],
      write: ["Answer [1]."],
    });
    const { on, steps } = recorder();

    const { answer } = await research("How do refunds work?", provider, on);

    expect(steps).toContain(
      'Skipping the search "blank": the page has no text',
    );
    expect(steps).toContain(
      'Skipping the search "file": the result isn\'t a web page',
    );
    expect(readPage).not.toHaveBeenCalledWith("file:///etc/passwd");
    expect(calls.filter((c) => c.stage === "extract")).toHaveLength(1);
    expect(answer).toContain(
      "[1] Law 9 Fake 2Jcitation (https://example.com/a%5B2%5D)",
    );
  });

  it("skips a repeated address and cites the one a redirect ends on", async () => {
    vi.stubEnv("BRAVE_SEARCH_KEY", "brave-key");
    vi.mocked(searchWeb).mockResolvedValue([
      { title: "Law", url: "https://example.com/law", description: "" },
    ]);
    vi.mocked(readPage).mockResolvedValue({
      url: "https://example.com/laws/final",
      text: "Page text",
    });
    const { provider, calls } = scriptedProvider({
      plan: [plan([], ["law", "law again"])],
      extract: ["- a"],
      write: ["Answer [1]."],
    });

    const { answer } = await research(
      "How do refunds work?",
      provider,
      recorder().on,
    );

    expect(calls.filter((c) => c.stage === "extract")).toHaveLength(1);
    expect(answer).toContain("[1] Law (https://example.com/laws/final)");
  });

  it("starts extracting each page as soon as it loads", async () => {
    vi.stubEnv("BRAVE_SEARCH_KEY", "brave-key");
    vi.mocked(searchWeb).mockImplementation(async (query) => [
      { title: query, url: `https://example.com/${query}`, description: "" },
    ]);
    let loadSlow: (page: WebPage) => void = () => {};
    vi.mocked(readPage).mockImplementation((url) =>
      url.endsWith("/slow")
        ? new Promise((resolve) => (loadSlow = resolve))
        : Promise.resolve({ url, text: "Fast page" }),
    );
    const { provider, calls } = scriptedProvider({
      plan: [plan([], ["slow", "fast"])],
      extract: ["- fast", "- slow"],
      write: ["Answer [1][2]."],
    });

    const run = research("How do refunds work?", provider, recorder().on);
    await vi.waitFor(() =>
      expect(calls.filter((c) => c.stage === "extract")).toHaveLength(1),
    );
    expect(calls.at(-1)!.messages[0].content).toContain("Fast page");
    loadSlow({ url: "https://example.com/slow", text: "Slow page" });
    await run;

    expect(calls.filter((c) => c.stage === "extract")).toHaveLength(2);
  });

  it("skips a search with no results", async () => {
    vi.stubEnv("BRAVE_SEARCH_KEY", "brave-key");
    vi.mocked(searchWeb).mockResolvedValue([]);
    const { provider, calls } = scriptedProvider({
      plan: [plan(["refunds"], ["nothing"])],
      extract: ["- 30 days to ask"],
      write: ["Within 30 days [1]."],
    });
    const { on, steps } = recorder();

    await research("How do refunds work?", provider, on);

    expect(steps).toContain('Skipping the search "nothing": no results');
    expect(readPage).not.toHaveBeenCalled();
    expect(calls.filter((c) => c.stage === "extract")).toHaveLength(1);
  });

  it("throws when an extraction fails, after reporting the spend of the calls that finished", async () => {
    const { provider } = scriptedProvider({
      plan: [plan(["refunds", "expenses"])],
      extract: [new Error("overloaded"), "- Paid with payroll"],
    });
    const { on, spent } = recorder();

    await expect(
      research("How do refunds work?", provider, on),
    ).rejects.toThrow("overloaded");
    expect(spent).toEqual(["small", "large"]);
  });

  it("throws when the writing call fails", async () => {
    const { provider } = scriptedProvider({
      plan: [plan(["refunds"])],
      extract: ["- 30 days to ask"],
      write: [new Error("overloaded")],
    });

    await expect(
      research("How do refunds work?", provider, recorder().on),
    ).rejects.toThrow("overloaded");
  });

  it("counts [1, 2] as citing both sources", async () => {
    const { provider } = scriptedProvider({
      plan: [plan(["refunds", "expenses", "travel"])],
      extract: ["- a", "- b", "- c"],
      write: ["Both apply [1, 3]."],
    });

    const { answer } = await research(
      "How do refunds work?",
      provider,
      recorder().on,
    );

    expect(answer).toContain(
      "\n\nSources\n[1] Refunds (/policies/refunds)\n[3] Travel (/policies/travel)",
    );
    expect(answer).not.toContain("Expenses");
  });

  it("lists the sources as read, not cited, when the answer cites none", async () => {
    const { provider } = scriptedProvider({
      plan: [plan(["refunds"])],
      extract: ["- Nothing relevant."],
      write: ["The notes don't answer this."],
    });

    const { answer } = await research(
      "What's the CEO's name?",
      provider,
      recorder().on,
    );

    expect(answer).toBe(
      "The notes don't answer this.\n\nSources read\n[1] Refunds (/policies/refunds)",
    );
  });

  it("throws when the answer is cut off at the token cap", async () => {
    const { provider } = scriptedProvider({
      plan: [plan(["refunds"])],
      extract: ["- 30 days to ask"],
      write: [{ text: "Within 30", truncated: true }],
    });
    const { on, spent } = recorder();

    await expect(
      research("How do refunds work?", provider, on),
    ).rejects.toThrow("The answer was cut off at 2048 tokens.");
    expect(spent).toEqual(["small", "large", "large"]);
  });

  it("throws when an extraction is cut off at the token cap", async () => {
    const { provider } = scriptedProvider({
      plan: [plan(["refunds"])],
      extract: [{ text: "- 30 days", truncated: true }],
    });

    await expect(
      research("How do refunds work?", provider, recorder().on),
    ).rejects.toThrow(
      "The extraction for source [1] was cut off at 1024 tokens.",
    );
  });

  it("throws when the plan finds no sources", async () => {
    const { provider } = scriptedProvider({ plan: [plan([])] });

    await expect(
      research("What's the weather?", provider, recorder().on),
    ).rejects.toThrow("Found no sources");
  });

  it("counts every call of the chain in the session's cost", async () => {
    const { provider } = scriptedProvider({
      plan: ["oops", plan(["refunds", "expenses"])],
      extract: ["- a", "- b"],
      write: ["Answer [1][2]."],
    });
    const session = new Session(provider, "small", "Be brief.");

    await research("How do refunds work?", provider, {
      step: () => {},
      text: () => {},
      spend: (model, usage) => session.record(model, usage),
    });

    const cost = session.cost();
    expect(cost.input_tokens).toBe(50);
    expect(cost.output_tokens).toBe(25);
    expect(cost.models.map((m) => [m.model, m.input_tokens])).toEqual([
      ["small", 20],
      ["large", 30],
    ]);
  });
});

describe("model roles", () => {
  it("lists each provider's small model before its large one", () => {
    expect(
      anthropic()
        .models.slice(0, 2)
        .map((m) => m.id),
    ).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5"]);
    expect(
      openai()
        .models.slice(0, 2)
        .map((m) => m.id),
    ).toEqual(["gpt-5.4-mini", "gpt-5.5"]);
    expect(
      claudeCli()
        .models.slice(0, 2)
        .map((m) => m.id),
    ).toEqual(["haiku", "sonnet"]);
  });
});

describe("parsePlan", () => {
  const slugs = ["refunds", "expenses"];

  it("accepts JSON inside a code fence and drops repeats", () => {
    expect(
      parsePlan(
        '```json\n{"policies":["refunds","refunds"],"searches":[]}\n```',
        slugs,
      ),
    ).toEqual({ plan: { policies: ["refunds"], searches: [] } });
  });

  it("rejects more than 3 searches", () => {
    const result = parsePlan(plan([], ["a", "b", "c", "d"]), slugs);
    expect(result).toHaveProperty("error");
  });
});

describe("cited", () => {
  it.each([
    ["[2]", [2]],
    ["[1, 3]", [1, 3]],
    ["[1; 2]", [1, 2]],
    ["[ 1 ]", [1]],
    ["[^1]", [1]],
    ["[1-3]", [1, 2, 3]],
    ["[1–2, 5]", [1, 2, 5]],
    ["[2020-2021]", []],
    ["[1-999999999]", []],
    ["[a] (1)", []],
  ])("reads %s", (text, numbers) => {
    expect([...cited(text)]).toEqual(numbers);
  });
});
