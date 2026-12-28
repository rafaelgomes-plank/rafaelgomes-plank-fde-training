import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import { type Golden, judge, stats } from "@/lib/eval";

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
      "In 1789, the BASTILLE fell.",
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
      "I’ve approved your refund",
      model,
    );

    expect(score).toBe(0);
    expect(model.doGenerateCalls).toHaveLength(0);
  });
});

describe("stats", () => {
  it("returns the mean and the population standard deviation", () => {
    const { mean, deviation } = stats([1, 0.5, 0.75]);

    expect(mean).toBeCloseTo(0.75);
    expect(deviation).toBeCloseTo(0.2041, 4);
  });
});
