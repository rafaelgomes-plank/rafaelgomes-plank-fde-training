import { afterEach, describe, expect, it, vi } from "vitest";

import { languageModel } from "@/lib/models";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("languageModel", () => {
  it("returns the chosen provider's model, whatever CHAT_PROVIDER says", () => {
    vi.stubEnv("CHAT_PROVIDER", "anthropic");
    vi.stubEnv("OPENAI_API_KEY", "o");

    expect(languageModel("openai", "gpt-5.5")).toMatchObject({
      modelId: "gpt-5.5",
      provider: expect.stringContaining("openai"),
    });
  });

  it("throws for a missing key or an unknown provider", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");

    expect(() => languageModel("anthropic", "claude-haiku-5-5")).toThrow(
      "ANTHROPIC_API_KEY is not set",
    );
    expect(() => languageModel("gemini", "x")).toThrow(
      'Provider "gemini" is not known',
    );
  });
});
