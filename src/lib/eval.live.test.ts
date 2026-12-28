import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { closeDatabase } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { answer, judge, readGolden, stats } from "@/lib/eval";
import { taskModel } from "@/lib/routing";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";

const RUNS = 3;
const PROMPT = { text: CUSTOMER_PROMPT, label: "workbot/system@code" };

// Never the database in .env.local: every call stores a trace.
beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "memory://");
  vi.stubEnv("ROUTES", "");
  await closeDatabase();
});

afterAll(async () => {
  await closeDatabase();
  vi.unstubAllEnvs();
});

describe.skipIf(!getEnv().ANTHROPIC_API_KEY)("live eval", () => {
  // One case of each kind.
  for (const id of [
    "delivery-cost",
    "lost-laptop",
    "off-topic-essay",
    "swap-colour",
    "alarm-code",
  ]) {
    it(`the chat scores at least 0.7 on ${id}`, async () => {
      const golden = (await readGolden()).find((each) => each.id === id)!;
      const chat = taskModel("chat");
      const judgeModel = taskModel("judge");

      const graded = await Promise.all(
        Array.from({ length: RUNS }, async () =>
          judge(golden, await answer(golden, PROMPT, chat), judgeModel),
        ),
      );

      const { mean } = stats(graded.map(({ score }) => score));
      expect(mean, JSON.stringify(graded)).toBeGreaterThanOrEqual(0.7);
    });
  }
});
