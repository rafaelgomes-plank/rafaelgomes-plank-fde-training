import { spawnSync } from "node:child_process";

import { afterAll, describe, expect, it, vi } from "vitest";

import { getEnv } from "@/lib/env";
import { triage } from "@/lib/intake";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import { taskModel } from "@/lib/routing";

const hasClaude = !spawnSync("claude", ["--version"]).error;

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("live triage", () => {
  for (const [provider, available] of [
    ["claude-cli", hasClaude],
    ["anthropic", Boolean(getEnv().ANTHROPIC_API_KEY)],
    ["openai", Boolean(getEnv().OPENAI_API_KEY)],
  ] as const) {
    it.skipIf(!available)(`${provider} triages a broken printer`, async () => {
      vi.stubEnv("ROUTES", `triage=${provider}/small`);
      vi.stubEnv("VERCEL_ENV", undefined);

      const { title, team, priority } = await triage(
        "Hi, the label printer in the warehouse has been printing blank labels since this morning, so we can't ship any orders. I already changed the roll and restarted it.",
        taskModel("triage"),
      );

      expect(team).toBe(RequestTeam.Operations);
      expect([RequestPriority.High, RequestPriority.Normal]).toContain(
        priority,
      );
      expect(title).toMatch(/printer|label/i);
    });
  }
});
