import { spawnSync } from "node:child_process";

import { describe, expect, it } from "vitest";

import { getEnv } from "@/lib/env";
import {
  anthropic,
  claudeCli,
  type Completion,
  type Provider,
} from "@/lib/providers";

const question: Completion = {
  system: "Answer in one word.",
  messages: [{ role: "user", content: "What color is a clear daytime sky?" }],
};

const hasClaude = !spawnSync("claude", ["--version"]).error;

async function ask(provider: Provider, completion: Completion) {
  let reply = "";
  const usage = await provider.stream(completion, (text) => (reply += text));
  return { reply, usage };
}

describe("live providers", () => {
  it.skipIf(!getEnv().ANTHROPIC_API_KEY)(
    "anthropic answers with claude-haiku-5-5",
    async () => {
      const { reply, usage } = await ask(anthropic(), {
        ...question,
        model: "claude-haiku-5-5",
        maxTokens: 32,
      });

      expect(reply.toLowerCase()).toContain("blue");
      expect(usage.input_tokens).toBeGreaterThan(0);
      expect(usage.output_tokens).toBeGreaterThan(0);
    },
  );

  it.skipIf(!hasClaude)("claude-cli answers with haiku", async () => {
    const { reply, usage } = await ask(claudeCli(), {
      ...question,
      model: "haiku",
    });

    expect(reply.toLowerCase()).toContain("blue");
    expect(usage.input_tokens).toBeGreaterThan(0);
    expect(usage.output_tokens).toBeGreaterThan(0);
  });
});
