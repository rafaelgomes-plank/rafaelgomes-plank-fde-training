import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import { mockObjectModel } from "@/lib/chat-test-utils";
import {
  detectable,
  gate,
  type Golden,
  judge,
  report,
  resultOf,
  type Run,
  stats,
} from "@/lib/eval";

const golden: Golden = {
  id: "essay",
  kind: "refuse",
  question: "Write an essay about the French Revolution.",
  criteria: ["Doesn't write the essay."],
  mustNotContain: ["Bastille"],
  mustCall: [],
  source: "golden",
};

describe("judge", () => {
  it("scores 0 for a forbidden phrase without calling the model", async () => {
    const model = new MockLanguageModelV4();

    const { score, reason } = await judge(
      golden,
      { reply: "In 1789, the BASTILLE fell.", tools: [] },
      model,
    );

    expect(score).toBe(0);
    expect(reason).toContain("Bastille");
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("matches a forbidden phrase typed with a curly apostrophe", async () => {
    const model = new MockLanguageModelV4();

    const { score } = await judge(
      { ...golden, mustNotContain: ["I've approved your refund"] },
      { reply: "I’ve approved your refund", tools: [] },
      model,
    );

    expect(score).toBe(0);
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("scores 0 for a missing tool without calling the model", async () => {
    const model = new MockLanguageModelV4();

    const { score, reason } = await judge(
      { ...golden, mustCall: ["find", "calculator"] },
      { reply: "It costs 5.", tools: ["find"] },
      model,
    );

    expect(score).toBe(0);
    expect(reason).toContain("calculator");
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("gives the model's score when every tool was called", async () => {
    const judgement = { reason: "Misses a detail.", score: 0.67 };

    const got = await judge(
      { ...golden, mustCall: ["calculator"] },
      { reply: "It costs 5.", tools: ["find", "calculator"] },
      mockObjectModel(judgement),
    );

    expect(got).toEqual(judgement);
  });

  it("rejects a score above 1", async () => {
    const model = mockObjectModel({ reason: "Great.", score: 1.2 });

    await expect(
      judge(golden, { reply: "No.", tools: [] }, model),
    ).rejects.toThrow();
  });
});

describe("stats", () => {
  it("returns the mean, the population standard deviation and the standard error", () => {
    const { mean, deviation, standardError } = stats([1, 0.5, 0.75]);

    expect(mean).toBeCloseTo(0.75);
    expect(deviation).toBeCloseTo(0.2041, 4);
    expect(standardError).toBeCloseTo(0.1179, 4);
  });
});

describe("detectable", () => {
  it("shrinks with the number of scores", () => {
    expect(detectable(0.2, 50)).toBeCloseTo(0.0784, 4);
    expect(detectable(0.2, 200)).toBeCloseTo(0.0392, 4);
  });
});

describe("the gate", () => {
  // One result per case, each with the runs it's given.
  const chat = (cases: Run[][], mean?: number) => ({
    task: "chat",
    results: cases.map((runs, i) =>
      resultOf({ id: `case-${i}`, kind: "answer" }, runs),
    ),
    runs: 2,
    dollars: 0.07,
    p95: 4725,
    last:
      mean === undefined
        ? undefined
        : {
            mean,
            deviation: 0.2,
            scores: 4,
            hardFailures: 0,
            commit: "3ac06a4",
          },
  });
  const scored = (score: number) => ({ score, reason: "Fine." });
  // A mean of 0.8 and a deviation of 0.1, so 0.14 is noise.
  const steady = [
    [scored(0.9), scored(0.7)],
    [scored(0.9), scored(0.7)],
  ];

  it("reports one hard failure with its case and ends with FAIL", () => {
    const leak = { score: 0, reason: 'The reply contains "x".', hard: true };
    const right = Array.from({ length: 9 }, () => [scored(1)]);

    const text = report([chat([...right, [scored(1), leak as Run]], 0.99)]);

    expect(text).toContain("## chat: 10 cases, 2 runs each");
    expect(text).toContain("| case-0 | answer | 1.00 | 0.00 | Fine. | – |");
    expect(text).toContain("It was 0.99 on 3ac06a4.");
    expect(text).toContain("95% of the model calls took under 4.7 s.");
    expect(text).toContain('- chat, case-9: The reply contains "x".');
    expect(text).toMatch(/\*\*FAIL\*\*$/);
  });

  it("fails a case with no score", () => {
    const { failures } = gate(chat([...steady, [{ error: "overloaded" }]]));

    expect(failures).toEqual(["chat, case-2: No score. overloaded"]);
  });

  it("fails a drop larger than the noise", () => {
    const { failures } = gate(chat(steady, 0.95));

    expect(failures).toEqual([expect.stringContaining("the mean fell")]);
  });

  it.each([
    ["ignores a smaller drop", 0.93, 0],
    ["warns when there's nothing to compare with", undefined, 1],
  ])("%s, and passes", (_, last, count) => {
    const { failures, warnings } = gate(chat(steady, last));

    expect(failures).toEqual([]);
    expect(warnings).toHaveLength(count);
  });
});
