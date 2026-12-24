import { expect, it } from "vitest";

import { researcherResult } from "@/lib/frameworks/researcher";
import { newNotebook } from "@/lib/frameworks/tools";

it("keeps the SDK's own total apart from the dollars", () => {
  const result = researcherResult({
    notebook: newNotebook("Can a support agent approve a 250 refund alone?"),
    model: "gpt-6-luna",
    usage: { input_tokens: 1_000_000, output_tokens: 100_000 },
    toolCalls: 4,
    ms: 1000,
    reachedLimit: false,
    sdkDollars: 9,
  });

  expect(result.dollars).toBeCloseTo(0.15, 12);
  expect(result.sdkDollars).toBe(9);
  expect(result.usage.cost_usd).toBeUndefined();
});
