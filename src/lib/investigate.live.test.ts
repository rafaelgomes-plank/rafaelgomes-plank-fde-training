import { describe, expect, it } from "vitest";

import { getEnv } from "@/lib/env";
import { investigate } from "@/lib/investigate";
import { languageModel } from "@/lib/models";

describe("live investigation", () => {
  it.skipIf(!getEnv().ANTHROPIC_API_KEY)(
    "finds the support agents' refund limit with an analyst and its specialists",
    async () => {
      const { stopped, report, cost } = await investigate(
        "Can a support agent approve a $250 refund alone?",
        {
          analyst: languageModel("anthropic", "claude-sonnet-5-5"),
          specialist: languageModel("anthropic", "claude-haiku-5-5"),
        },
      );

      expect(stopped, report).toBe("answered");
      expect(report).toMatch(/\b100\b/);
      expect(report).toMatch(
        /\(policies\/refunds#refund-limits\)|\(manuals\/processing-refunds#/,
      );
      expect(cost.analyst).toBeGreaterThan(0);
      expect(cost.knowledge).toBeGreaterThan(0);
    },
  );
});
