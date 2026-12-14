import { spawnSync } from "node:child_process";

import { afterEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/chat/route";
import { readChunks } from "@/lib/chat-test-utils";
import { getEnv } from "@/lib/env";

const body = JSON.stringify({
  id: "live",
  messages: [
    {
      id: "m1",
      role: "user",
      parts: [{ type: "text", text: "What is 1234 times 5678?" }],
    },
  ],
});

const hasClaude = !spawnSync("claude", ["--version"]).error;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("live chat", () => {
  it.skipIf(!hasClaude)("the Claude CLI streams a text reply", async () => {
    vi.stubEnv("CHAT_MODEL", "haiku");
    vi.stubEnv("VERCEL_ENV", undefined);

    const response = await POST(
      new Request("http://localhost/api/chat", { method: "POST", body }),
    );

    expect(response.status).toBe(200);
    const types = (await readChunks(response)).map((chunk) => chunk.type);
    expect(types).toContain("text-delta");
    expect(types).not.toContain("error");
  });

  for (const [model, key] of [
    ["claude-haiku-5-5", getEnv().ANTHROPIC_API_KEY],
    ["gpt-5.4-mini", getEnv().OPENAI_API_KEY],
  ] as const) {
    it.skipIf(!key)(`${model} streams a calculator call`, async () => {
      vi.stubEnv("CHAT_MODEL", model);

      const response = await POST(
        new Request("http://localhost/api/chat", { method: "POST", body }),
      );

      expect(response.status).toBe(200);
      const chunks = await readChunks(response);
      expect(chunks).toContainEqual(
        expect.objectContaining({
          type: "tool-input-available",
          toolName: "calculator",
        }),
      );
      expect(chunks).toContainEqual(
        expect.objectContaining({
          type: "tool-output-available",
          output: { ok: true, output: "7006652" },
        }),
      );
    });
  }
});
