import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Completion, Provider, Usage } from "@/lib/providers";
import { parsePlan, research, type ResearchEvents } from "@/lib/research";
import { Session } from "@/lib/session";
import { readPage, searchWeb, WebError } from "@/lib/web";

vi.mock("@/lib/web", async (original) => ({
  ...(await original<typeof import("@/lib/web")>()),
  searchWeb: vi.fn(),
  readPage: vi.fn(),
}));

type Stage = "plan" | "extract" | "write";
type Reply = string | Error;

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
      for (const piece of reply.match(/[\s\S]{1,8}/g) ?? []) events.text(piece);
      return usage;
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

const ANSWER = `You can get a refund within 30 days [1]. Claims are paid with payroll [2].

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
      write: [ANSWER],
    });
    const { on, steps, streamed, spent } = recorder();

    const answer = await research("How do refunds work?", provider, on);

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

    await research("How do refunds work?", provider, recorder().on);

    expect(searchWeb).not.toHaveBeenCalled();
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
      return `Page at ${url}`;
    });
    const { provider, calls } = scriptedProvider({
      plan: [plan(["refunds"], ["law", "down", "broken"])],
      extract: ["- a", "- b", "- c"],
      write: ["Answer [1][2][3]."],
    });
    const { on, steps } = recorder();

    await research("How do refunds work?", provider, on);

    expect(searchWeb).toHaveBeenCalledWith("law", 1, "brave-key");
    expect(steps).toContain(
      'Skipping the search "broken": Brave Search answered HTTP 500',
    );
    const extracts = calls
      .filter((c) => c.stage === "extract")
      .map((c) => c.messages[0].content);
    expect(extracts[0]).toContain("Source [1] Refunds (/policies/refunds)");
    expect(extracts[1]).toContain(
      "Source [2] About law (https://example.com/law)",
    );
    expect(extracts[1]).toContain("<untrusted_web_content");
    expect(extracts[1]).toContain("Page at https://example.com/law");
    expect(extracts[2]).toContain(
      "Source [3] About down (https://example.com/down)",
    );
    expect(extracts[2]).toContain("Snippet on down");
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

  it("throws when an extraction fails", async () => {
    const { provider } = scriptedProvider({
      plan: [plan(["refunds"])],
      extract: [new Error("overloaded")],
    });

    await expect(
      research("How do refunds work?", provider, recorder().on),
    ).rejects.toThrow("overloaded");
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
