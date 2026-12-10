import { spawnSync } from "node:child_process";

import { describe, expect, it } from "vitest";

import { getEnv } from "@/lib/env";
import {
  anthropic,
  claudeCli,
  type Completion,
  openai,
  type Provider,
  type ToolCall,
} from "@/lib/providers";
import { calculatorTool } from "@/lib/tools";

const question: Completion = {
  system: "Answer in one word.",
  messages: [{ role: "user", content: "What color is a clear daytime sky?" }],
};

const hasClaude = !spawnSync("claude", ["--version"]).error;

async function ask(provider: Provider, completion: Completion) {
  let reply = "";
  const calls: ToolCall[] = [];
  const usage = await provider.stream(completion, {
    text: (text) => (reply += text),
    tool: (call) => calls.push(call),
  });
  return { reply, usage, calls };
}

const multiply: Completion = {
  system: "Use the calculator for any arithmetic. Reply with the number only.",
  messages: [{ role: "user", content: "What is 1234 times 5678?" }],
  tools: [calculatorTool],
  maxTokens: 512,
};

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

  for (const [factory, model, key] of [
    [anthropic, "claude-haiku-5-5", getEnv().ANTHROPIC_API_KEY],
    [openai, "gpt-5.4-mini", getEnv().OPENAI_API_KEY],
  ] as const) {
    it.skipIf(!key)(`${model} multiplies through the calculator`, async () => {
      const { reply, calls } = await ask(factory(), { ...multiply, model });

      expect(calls.map((call) => call.name)).toContain("calculator");
      expect(calls.every((call) => call.result.ok)).toBe(true);
      expect(reply.replace(/[,\s]/g, "")).toContain("7006652");
    });
  }
});
