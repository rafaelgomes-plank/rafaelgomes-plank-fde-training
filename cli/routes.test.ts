import { readFile } from "node:fs/promises";

import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { scriptedModel } from "@/lib/chat-test-utils";
import { extract } from "@/lib/extract";
import { routeModel } from "@/lib/routing";
import { clearTraces } from "@/lib/test-db";
import { traced } from "@/lib/tracing";

import { IntakeCases, main } from "./routes";

vi.mock("@/lib/routing", async (original) => ({
  ...(await original<typeof import("@/lib/routing")>()),
  routeModel: vi.fn(),
}));
vi.mock("@/lib/extract", async (original) => ({
  ...(await original<typeof import("@/lib/extract")>()),
  extract: vi.fn(),
}));
vi.mock("@/lib/extract-eval", async (original) => ({
  ...(await original<typeof import("@/lib/extract-eval")>()),
  readLabels: async () => ({
    "one.txt": { kind: "email", expected: { sender: "Dana", subject: "Hi" } },
    "two.txt": { kind: "letter", expected: { sender: "Sam" } },
  }),
  openRenderer: async () => ({ close: async () => {} }),
  evalSource: async () => ({ type: "text", text: "Hello", origin: "test" }),
}));
vi.mock("@/lib/eval", async (original) => {
  const actual = await original<typeof import("@/lib/eval")>();
  return {
    ...actual,
    readGolden: async () => (await actual.readGolden()).slice(0, 2),
  };
});

// Answers every call with the same JSON.
function answering(modelId: string, value: unknown) {
  const { doGenerate } = scriptedModel(
    ...Array(100).fill({ text: JSON.stringify(value) }),
  );
  return traced(new MockLanguageModelV4({ modelId, doGenerate }));
}

const triaged = {
  title: "Broken door",
  details: "It's stuck.",
  team: "operations",
  priority: "normal",
};

describe("pnpm routes", () => {
  let printed: string;

  beforeEach(async () => {
    await clearTraces();
    vi.stubEnv("ANTHROPIC_API_KEY", "a");
    vi.stubEnv("OPENAI_API_KEY", "o");
    vi.stubEnv("VOYAGE_API_KEY", "");
    vi.spyOn(console, "log").mockImplementation((text: string) => {
      printed = text;
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it("scores the team and the priority, and shows a provider without a key", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.mocked(routeModel).mockImplementation(() =>
      answering("claude-haiku-5-5", triaged),
    );

    await main(["--task", "triage"]);

    // Of the 12 cases, 2 are right, 7 half right and 3 wrong.
    expect(printed).toContain("| triage | anthropic/small | 0.458 | 0.320 |");
    expect(printed).toContain("| triage | openai/large | no key |");
    expect(process.exitCode).toBeUndefined();
  });

  it("scores the share of right fields, and 0 for a wrong kind", async () => {
    vi.mocked(routeModel).mockImplementation(() =>
      answering("gpt-5.5", { kind: "email" }),
    );
    vi.mocked(extract).mockResolvedValue({
      data: { sender: "Dana", subject: "Bye" },
      confidence: {},
      review: [],
      attempts: 1,
      cut: false,
    });

    await main(["--task", "extract", "--provider", "openai", "--runs", "1"]);

    expect(printed).toContain("| extract | openai/large | 0.250 | 0.250 |");
  });

  it("shows a failed row, and still measures the others", async () => {
    vi.mocked(routeModel).mockImplementation((route) => {
      if (route === "openai/large") throw new Error("no credits");
      return answering("gpt-5.4-mini", triaged);
    });

    await main(["--task", "triage", "--provider", "openai"]);

    expect(printed).toContain("| triage | openai/small | 0.458 |");
    expect(printed).toContain("| triage | openai/large | failed: no credits |");
    expect(process.exitCode).toBe(1);
  });

  it("leaves the judge's cost out of the chat's row", async () => {
    vi.mocked(routeModel).mockImplementation((route) =>
      answering(
        route === "anthropic/large" ? "claude-sonnet-5-5" : "claude-haiku-5-5",
        { reason: "Right.", score: 1 },
      ),
    );

    await main(["--task", "chat", "--provider", "anthropic", "--runs", "1"]);

    // The small model also judges: 10 tokens in and 5 out, once per case.
    expect(printed).toMatch(
      /\| chat \| anthropic\/small \| 1.000 \| 0.000 \| \$0.00000 \| .* \| 2 \|/,
    );
    expect(printed).toMatch(/\| chat \| anthropic\/large .* \| 2 \|/);
  });

  it("refuses a run count over 10", async () => {
    await main(["--runs", "11"]);

    expect(process.exitCode).toBe(1);
  });
});

describe("intake.json", () => {
  it("has 4 valid cases per team, with every priority", async () => {
    const text = await readFile("content/eval/intake.json", "utf8");
    const cases = IntakeCases.parse(JSON.parse(text));

    expect(cases.map(({ team }) => team).sort()).toEqual([
      ...Array(4).fill("finance"),
      ...Array(4).fill("operations"),
      ...Array(4).fill("support"),
    ]);
    expect(new Set(cases.map(({ priority }) => priority)).size).toBe(3);
  });
});
