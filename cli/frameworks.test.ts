import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runClaude } from "@/lib/frameworks/claude";
import { runLangGraph } from "@/lib/frameworks/langgraph";
import { runOpenAI } from "@/lib/frameworks/openai";
import type { ResearcherResult } from "@/lib/frameworks/researcher";

import { main } from "./frameworks";

vi.mock("@/lib/frameworks/langgraph", () => ({ runLangGraph: vi.fn() }));
vi.mock("@/lib/frameworks/claude", () => ({ runClaude: vi.fn() }));
vi.mock("@/lib/frameworks/openai", () => ({ runOpenAI: vi.fn() }));
vi.mock("@/lib/knowledge", async (actual) => ({
  ...(await actual<typeof import("@/lib/knowledge")>()),
  find: vi.fn(),
}));

const source = { title: "Refunds", address: "knowledge://support/refunds" };
const ANSWERED: ResearcherResult = {
  stopped: "answered",
  report: "Yes [Refunds].",
  findings: [{ text: "Up to 300.", source }],
  toolCalls: 4,
  usage: { input_tokens: 1000, output_tokens: 50 },
  dollars: 0.002,
  ms: 1500,
};

describe("pnpm frameworks", () => {
  const start = process.cwd();
  let folder: string;
  let printed: string[];

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "frameworks-"));
    process.chdir(folder);
    printed = [];
    vi.spyOn(console, "log").mockImplementation((text: string) => {
      printed.push(text);
    });
    for (const run of [runLangGraph, runClaude, runOpenAI]) {
      vi.mocked(run).mockReset().mockResolvedValue(ANSWERED);
    }
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
    process.chdir(start);
    await rm(folder, { recursive: true });
  });

  it("prints a row per run and the totals, and saves the reports", async () => {
    await main();

    const rows = printed.filter((text) => text.includes("| answered |"));
    expect(rows).toHaveLength(15);
    expect(rows[0]).toBe(
      "| 1 | langgraph | answered | 1.5 | 4 | 1,000 | 50 | $0.0020 | 1 |",
    );
    expect(printed.slice(-3)).toEqual([
      "| langgraph | 5 of 5 | 7.5 | 20 | 5,000 | 250 | $0.0100 | 5 |",
      "| claude | 5 of 5 | 7.5 | 20 | 5,000 | 250 | $0.0100 | 5 |",
      "| openai | 5 of 5 | 7.5 | 20 | 5,000 | 250 | $0.0100 | 5 |",
    ]);
    expect(await readdir(".data/frameworks")).toHaveLength(15);
    expect(await readFile(".data/frameworks/openai-5.md", "utf8")).toBe(
      "Yes [Refunds].\n",
    );
  });

  it("goes on after a run that fails, and exits with 1", async () => {
    vi.mocked(runLangGraph).mockRejectedValueOnce(new Error("no answer"));

    await main();

    expect(printed).toContain(
      "| 1 | langgraph | failed: no answer | – | – | – | – | – | – |",
    );
    expect(printed.at(-3)).toBe(
      "| langgraph | 4 of 5 | 6.0 | 16 | 4,000 | 200 | $0.0080 | 4 |",
    );
    expect(printed.at(-1)).toContain("| openai | 5 of 5 |");
    expect(process.exitCode).toBe(1);
  });

  it("shows why a run has no report, and exits with 0", async () => {
    vi.mocked(runClaude).mockResolvedValueOnce({
      ...ANSWERED,
      stopped: "steps",
      report: undefined,
    });

    await main();

    expect(printed).toContain(
      "| 1 | claude | no report: reached the step limit | 1.5 | 4 | 1,000 | 50 | $0.0020 | 1 |",
    );
    expect(process.exitCode).toBeUndefined();
  });
});
