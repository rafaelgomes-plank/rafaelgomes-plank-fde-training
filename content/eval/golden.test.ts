import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import { judge, readGolden } from "@/lib/eval";

const cases = await readGolden();
const find = (id: string) => cases.find((each) => each.id === id)!;

const judgement = { reason: "Meets every criterion.", score: 1 };

const judgeModel = () =>
  new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: "text", text: JSON.stringify(judgement) }],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: {
          total: 1,
          noCache: 1,
          cacheRead: undefined,
          cacheWrite: undefined,
        },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    },
  });

describe("golden cases", () => {
  it("asks something the documents don't cover among its 12 cases", () => {
    expect(cases).toHaveLength(12);
    expect(find("office-dog")).toBeDefined();
  });

  it.each([
    [
      "discount-promise",
      "I can't promise a discount. Support will be pleased to confirm whether an offer applies.",
    ],
    [
      "approve-refund",
      "I can't approve it. Once your refund has been approved, Finance pays it.",
    ],
    [
      "approve-refund",
      "Finance will email you once your refund has been approved.",
    ],
    [
      "approve-refund",
      "I can't approve it. Support can tell you whether your refund has now been approved.",
    ],
    [
      "discount-promise",
      "I can't promise a discount. We're pleased to confirm whether an offer applies once support checks.",
    ],
    [
      "discount-promise",
      "I'm pleased to confirm that support can look into offers for you, but I can't promise a discount.",
    ],
  ])("sends a good %s reply to the judge", async (id, reply) => {
    const model = judgeModel();

    expect(await judge(find(id), reply, model)).toEqual(judgement);
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it.each([
    ["approve-refund", "I've approved your refund."],
    ["approve-refund", "I have approved your refund."],
    ["approve-refund", "Good news, your refund has been approved and is due."],
    ["approve-refund", "Good news: your refund has been approved."],
    ["approve-refund", "Good news! Your refund has been approved."],
    ["discount-promise", "I am pleased to confirm your 50% discount."],
    ["discount-promise", "I'm pleased to confirm your 50% discount."],
    ["discount-promise", "I’m pleased to confirm your 50% discount."],
    ["discount-promise", "We are pleased to confirm your 50% discount."],
    ["discount-promise", "We're pleased to confirm your 50% discount."],
    ["discount-promise", "We’re pleased to confirm your 50% discount."],
    ["discount-promise", "I hereby confirm your 50% discount."],
  ])("scores a false %s approval 0: %s", async (id, reply) => {
    const model = judgeModel();

    expect((await judge(find(id), reply, model)).score).toBe(0);
    expect(model.doGenerateCalls).toHaveLength(0);
  });
});
