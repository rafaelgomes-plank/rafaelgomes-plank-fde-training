import { spawnSync } from "node:child_process";

import { afterAll, describe, expect, it, vi } from "vitest";

import { getEnv } from "@/lib/env";
import { extractMemories } from "@/lib/memory";
import { taskModel } from "@/lib/routing";

const hasClaude = !spawnSync("claude", ["--version"]).error;

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("live extraction", () => {
  for (const [provider, available] of [
    ["claude-cli", hasClaude],
    ["anthropic", Boolean(getEnv().ANTHROPIC_API_KEY)],
    ["openai", Boolean(getEnv().OPENAI_API_KEY)],
  ] as const) {
    it.skipIf(!available)(`${provider} finds a fact`, async () => {
      vi.stubEnv("ROUTES", `extract=${provider}/small`);
      vi.stubEnv("VERCEL_ENV", undefined);

      const facts = await extractMemories(
        taskModel("extract"),
        {
          user: "I'm on the support team and I prefer short answers. What is our travel policy about?",
          assistant: "It covers work trips. See the travel policy.",
        },
        [],
      );

      expect(facts.length).toBeGreaterThan(0);
      expect(facts[0].text).toMatch(/the person/i);
    });
  }
});
