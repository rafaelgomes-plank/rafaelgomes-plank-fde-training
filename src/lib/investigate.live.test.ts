import { describe, expect, it } from "vitest";

import { getEnv } from "@/lib/env";
import { investigate } from "@/lib/investigate";
import { languageModel } from "@/lib/models";

describe("live investigation", () => {
  it.skipIf(!getEnv().ANTHROPIC_API_KEY)(
    "finds the support agents' refund limit with claude-haiku-5-5",
    async () => {
      const { stopped, report } = await investigate({
        question: "Can a support agent approve a $250 refund alone?",
        model: languageModel("anthropic", "claude-haiku-5-5"),
        limits: { steps: 10, dollars: 0.1, seconds: 150 },
        on: { thought: () => {}, tool: () => {} },
      });

      expect(stopped, report).toBe("answered");
      expect(report).toMatch(/\b100\b/);
      expect(report).toMatch(
        /\(policies\/refunds#refund-limits\)|\(manuals\/processing-refunds#/,
      );
    },
  );
});
