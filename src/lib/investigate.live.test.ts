import { describe, expect, it } from "vitest";

import { getEnv } from "@/lib/env";
import { investigate } from "@/lib/investigate";
import { languageModel } from "@/lib/models";

describe("live investigation", () => {
  it.skipIf(!getEnv().ANTHROPIC_API_KEY)(
    "answers from a company manual and a public store page",
    async () => {
      const { stopped, report, findings, dollars } = await investigate(
        'What do I send Finance to add a new supplier that costs 6,000 a year, and what does "A Light in the Attic" cost on https://books.toscrape.com/ ?',
        languageModel("anthropic", "claude-haiku-5-5"),
      );

      expect(stopped, report).toBe("answered");
      const cited = findings.map(({ source }) => source.location).join("\n");
      expect(cited).toContain("manuals/onboarding-suppliers#");
      expect(cited).toContain("books.toscrape.com");
      expect(report).toMatch(/quotes/i);
      expect(report).toContain("51.77");
      expect(dollars).toBeLessThan(0.3);
    },
  );
});
