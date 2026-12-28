import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import { mockObjectModel } from "@/lib/chat-test-utils";
import { detectable, type Golden, judge, stats } from "@/lib/eval";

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
