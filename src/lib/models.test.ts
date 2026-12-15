import { afterEach, describe, expect, it, vi } from "vitest";

import { languageModel, priceOf } from "@/lib/models";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("priceOf", () => {
  it("returns the listed price of a model", () => {
    expect(priceOf("claude-haiku-5-5")).toEqual({ input: 0.1, output: 0.5 });
    expect(priceOf("gpt-5.5")).toEqual({ input: 5, output: 30 });
  });

  it.each(["haiku", "unknown"])("throws for %s, which has no price", (id) => {
    expect(() => priceOf(id)).toThrow(`The model "${id}" has no listed price`);
  });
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
