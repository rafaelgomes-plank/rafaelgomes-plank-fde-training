import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockObjectModel } from "@/lib/chat-test-utils";
import { routeModel } from "@/lib/routing";

import { main } from "./eval";

vi.mock("@/lib/routing", async (original) => ({
  ...(await original<typeof import("@/lib/routing")>()),
  routeModel: vi.fn(),
}));
vi.mock("@/lib/eval", async (original) => {
  const chat = { question: "?", criteria: ["Right."], mustNotContain: [] };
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
  ])("calls no model for an unknown %s", async (_, argv) => {
    await main(argv);

    expect(model.doGenerateCalls).toHaveLength(0);
    expect(process.exitCode).toBe(1);
  });
});
