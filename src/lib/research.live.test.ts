import { describe, expect, it } from "vitest";

import { getEnv } from "@/lib/env";
import { anthropic } from "@/lib/providers";
import { research } from "@/lib/research";

describe("live research", () => {
  it.skipIf(!getEnv().ANTHROPIC_API_KEY)(
    "answers from the refunds policy with claude-haiku-5-5 in both roles",
    async () => {
      const provider = anthropic();
      const haiku = provider.models.find((m) => m.id === "claude-haiku-5-5")!;
      const steps: string[] = [];

      const { answer } = await research(
        "How many days does a customer have to ask for a refund?",
        { ...provider, models: [haiku, haiku] },
        { step: (s) => steps.push(s), text: () => {}, spend: () => {} },
      );

      expect(steps).toContain("Writing the answer");
      expect(answer).toMatch(/\[\d+\]/);
      expect(answer).toContain("/policies/refunds");
    },
  );
});
