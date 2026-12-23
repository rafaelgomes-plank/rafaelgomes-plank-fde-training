import { afterEach, describe, expect, it, vi } from "vitest";

async function loadMode(vercelEnv: string) {
  vi.stubEnv("VERCEL_ENV", vercelEnv);
  vi.stubEnv("INNGEST_SIGNING_KEY", "");
  vi.stubEnv("INNGEST_DEV", undefined);
  vi.resetModules();
  const { inngest } = await import("@/inngest/client");
  return inngest.mode;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("inngest client without a signing key", () => {
  it.each(["production", "preview"])(
    "runs in cloud mode on %s",
    async (env) => {
      expect(await loadMode(env)).toBe("cloud");
    },
  );

  it("stays in dev mode locally", async () => {
    expect(await loadMode("")).toBe("dev");
  });
});
