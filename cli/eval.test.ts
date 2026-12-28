import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockObjectModel, scriptedModel } from "@/lib/chat-test-utils";
import { routeModel } from "@/lib/routing";

import { type Entry, readScoreboard } from "@/lib/scoreboard";

import { main } from "./eval";

vi.mock("@/lib/routing", async (original) => ({
  ...(await original<typeof import("@/lib/routing")>()),
  routeModel: vi.fn(),
}));
vi.mock("@/lib/scoreboard", async (original) => ({
  ...(await original<typeof import("@/lib/scoreboard")>()),
  readScoreboard: vi.fn(async () => []),
}));
vi.mock("@/lib/eval", async (original) => {
  const chat = {
    question: "?",
    criteria: ["Right."],
    mustNotContain: [],
    mustCall: [],
  };
  return {
    ...(await original<typeof import("@/lib/eval")>()),
    readGolden: async () => [
      { ...chat, id: "refund", kind: "answer", smoke: true },
      { ...chat, id: "essay", kind: "refuse" },
      { ...chat, id: "code", kind: "refuse" },
    ],
    readIntake: async () => [
      { id: "printer", message: "a", team: "operations", priority: "low" },
      {
        ...{ id: "invoice", message: "b", team: "finance", priority: "low" },
        smoke: true,
      },
    ],
  };
});
vi.mock("@/lib/extract-eval", async (original) => ({
  ...(await original<typeof import("@/lib/extract-eval")>()),
  readLabels: async () => ({
    "one.txt": { kind: "email", expected: { sender: "Dana" }, smoke: true },
    "two.txt": { kind: "letter", expected: { sender: "Sam" } },
  }),
  openRenderer: async () => ({ close: async () => {} }),
  evalSource: async () => ({ type: "text", text: "Hello", origin: "test" }),
}));

describe("pnpm eval", () => {
  let printed: string[];
  // Judges every reply right, and is no use to the other tasks.
  const model = mockObjectModel({ reason: "Right.", score: 1 });

  const ids = () =>
    printed.flatMap((text) => /^\| (\S+) \| \w+ \| \d/.exec(text)?.[1] ?? []);

  beforeEach(() => {
    printed = [];
    model.doGenerateCalls.length = 0;
    vi.mocked(routeModel).mockReturnValue(model);
    vi.spyOn(console, "log").mockImplementation((text: string) => {
      printed.push(text);
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it.each([
    ["the chat by default", [], ["refund", "essay", "code"]],
    ["a task", ["--task", "triage"], ["printer", "invoice"]],
    [
      "every task",
      ["--task", "all"],
      [
        ...["refund", "essay", "code", "one.txt", "two.txt"],
        ...["printer", "invoice"],
      ],
    ],
    [
      "the smoke cases",
      ["--task", "all", "--smoke"],
      ["refund", "one.txt", "invoice"],
    ],
    ["a case", ["--task", "extract", "--only", "two.txt"], ["two.txt"]],
    ["a chat kind", ["--only", "refuse"], ["essay", "code"]],
  ])("scores %s", async (_, argv, expected) => {
    await main([...argv, "--runs", "1"]);

    expect(ids()).toEqual(expected);
  });

  it.each([
    ["task", ["--task", "voice"]],
    ["case", ["--only", "nothing"]],
    ["filter that leaves no case", ["--smoke", "--only", "refuse"]],
    ["recorded run, one of the smoke cases", ["--record", "--smoke"]],
  ])("calls no model for an unknown %s", async (_, argv) => {
    await main(argv);

    expect(model.doGenerateCalls).toHaveLength(0);
    expect(process.exitCode).toBe(1);
  });

  it.each([
    ["fails a mean of 0.69", 0.69, 1],
    ["passes a mean of 0.7", 0.7, undefined],
  ])("%s with --gate", async (_, score, exitCode) => {
    vi.mocked(routeModel).mockReturnValue(
      mockObjectModel({ reason: "Fine.", score }),
    );

    await main(["--gate", "--runs", "1"]);

    expect(process.exitCode).toBe(exitCode);
  });

  it("compares a smoke run with the smoke cases of the last recorded run", async () => {
    const figures = { deviation: 0, scores: 1, hardFailures: 0 };
    vi.mocked(readScoreboard).mockResolvedValueOnce([
      {
        ...{
          ...figures,
          mean: 0.95,
          task: "chat",
          smoke: { ...figures, mean: 0.9 },
        },
        ...{ date: "", commit: "", route: "", runs: 1 },
      } satisfies Entry,
    ]);
    vi.mocked(routeModel).mockReturnValue(
      mockObjectModel({ reason: "Fine.", score: 0.8 }),
    );

    await main(["--gate", "--smoke", "--runs", "1"]);

    expect(printed.at(-1)).toContain("fell from 0.90 to 0.80");
  });

  it("ends with the change that is noise for the scores of the run", async () => {
    // 2 runs of one case, each a reply and its judgement.
    const reply = { text: "Hello" };
    vi.mocked(routeModel).mockImplementation((route) =>
      route === "anthropic/large"
        ? scriptedModel(
            ...[1, 0.5].map((score) => ({
              text: JSON.stringify({ reason: "Fine.", score }),
            })),
          )
        : scriptedModel(reply, reply),
    );

    await main(["--task", "chat", "--only", "refund", "--runs", "2"]);

    // The deviation is 0.25, so 1.96 * 0.25 * sqrt(2 / 2).
    expect(printed.at(-1)).toContain("**Overall mean: 0.75**");
    expect(printed.at(-1)).toContain("The standard error is 0.18");
    expect(printed.at(-1)).toMatch(
      /a change under 0\.49 is noise at this size$/,
    );
  });
});
