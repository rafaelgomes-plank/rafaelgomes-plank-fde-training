import { spawnSync } from "node:child_process";

import { cookies } from "next/headers";
import { after } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/chat/route";
import { readChunks } from "@/lib/chat-test-utils";
import { closeDatabase } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { listMemories } from "@/lib/memory";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn(),
}));

function ask(text: string) {
  const body = JSON.stringify({
    id: "live",
    messages: [{ id: "m1", role: "user", parts: [{ type: "text", text }] }],
  });
  return POST(
    new Request("http://localhost/api/chat", { method: "POST", body }),
  );
}

function withVisitor(id: string | undefined) {
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (id ? { name, value: id } : undefined),
  } as unknown as Awaited<ReturnType<typeof cookies>>);
}

function useProvider(provider: string) {
  vi.stubEnv(
    "ROUTES",
    `chat=${provider}/large,summarize=${provider}/small,extract=${provider}/small`,
  );
}

const hasClaude = !spawnSync("claude", ["--version"]).error;

// Never the database in .env.local: these tests store memories.
beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "memory://");
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.mocked(after).mockReset();
  withVisitor(undefined);
  await closeDatabase();
});

afterAll(async () => {
  await closeDatabase();
  vi.unstubAllEnvs();
});

describe("live chat", () => {
  it.skipIf(!hasClaude)("the Claude CLI streams a text reply", async () => {
    useProvider("claude-cli");

    const response = await ask("What is 1234 times 5678?");

    expect(response.status).toBe(200);
    const types = (await readChunks(response)).map((chunk) => chunk.type);
    expect(types).toContain("text-delta");
    expect(types).not.toContain("error");
  });

  for (const [provider, available] of [
    ["claude-cli", hasClaude],
    ["anthropic", Boolean(getEnv().ANTHROPIC_API_KEY)],
    ["openai", Boolean(getEnv().OPENAI_API_KEY)],
  ] as const) {
    it.skipIf(!available)(`${provider} remembers a fact`, async () => {
      useProvider(provider);
      const visitor = crypto.randomUUID();
      withVisitor(visitor);

      const response = await ask(
        "I work in the finance team. Who handles refunds?",
      );
      await readChunks(response);
      for (const [task] of vi.mocked(after).mock.calls) {
        await (task as () => Promise<void>)();
      }

      const memories = await listMemories(visitor);
      expect(memories.length).toBeGreaterThan(0);
      expect(JSON.stringify(memories)).toMatch(/finance/i);
    });
  }

  for (const [provider, key] of [
    ["anthropic", getEnv().ANTHROPIC_API_KEY],
    ["openai", getEnv().OPENAI_API_KEY],
  ] as const) {
    it.skipIf(!key)(`${provider} streams a calculator call`, async () => {
      useProvider(provider);

      const response = await ask("What is 1234 times 5678?");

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
