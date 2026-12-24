import { spawnSync } from "node:child_process";

import { afterAll, describe, expect, it, vi } from "vitest";

import type { ChatMessage } from "@/lib/chat-message";
import { summarize } from "@/lib/context";
import { getEnv } from "@/lib/env";
import { taskModel } from "@/lib/routing";

const hasClaude = !spawnSync("claude", ["--version"]).error;

afterAll(() => {
  vi.unstubAllEnvs();
});

const messages: ChatMessage[] = [
  {
    id: "m1",
    role: "user",
    parts: [
      {
        type: "text",
        text: "I'm planning a work trip to Lisbon in March. What does the travel policy say about hotels?",
      },
    ],
  },
  {
    id: "m2",
    role: "assistant",
    parts: [
      {
        type: "text",
        text: "Hotels are covered up to the city's nightly limit, booked through the travel desk.",
      },
    ],
  },
  {
    id: "m3",
    role: "user",
    parts: [
      { type: "text", text: "Great, I'll book through the travel desk." },
    ],
  },
];

describe("live summary", () => {
  for (const [provider, available] of [
    ["claude-cli", hasClaude],
    ["anthropic", Boolean(getEnv().ANTHROPIC_API_KEY)],
    ["openai", Boolean(getEnv().OPENAI_API_KEY)],
  ] as const) {
    it.skipIf(!available)(`${provider} summarizes 3 messages`, async () => {
      vi.stubEnv("ROUTES", `summarize=${provider}/small`);
      vi.stubEnv("VERCEL_ENV", undefined);

      const summary = await summarize(taskModel("summarize"), messages);

      expect(summary).toMatch(/Lisbon/i);
      expect(summary.split(/\s+/).length).toBeLessThanOrEqual(150);
    });
  }
});
