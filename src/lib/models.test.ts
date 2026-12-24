import { APICallError, generateText, streamText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mockModel, mockTextModel, textStep } from "@/lib/chat-test-utils";
import { BACKENDS, languageModel, withFallback } from "@/lib/models";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("BACKENDS", () => {
  it("offers no Opus model", () => {
    const ids = BACKENDS.flatMap(({ provider }) =>
      provider.models.map(({ id }) => id),
    );

    expect(ids.join()).not.toContain("opus");
  });
});

describe("languageModel", () => {
  it("returns the chosen provider's model, whatever ROUTES says", () => {
    vi.stubEnv("ROUTES", "chat=anthropic/small");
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

describe("OUTAGE", () => {
  it.each([["anthropic"], ["openai, claude-haiku-5-5"]])(
    "fails the models that %s names",
    async (value) => {
      vi.stubEnv("ANTHROPIC_API_KEY", "a");
      vi.stubEnv("OUTAGE", value);
      const model = languageModel("anthropic", "claude-haiku-5-5");

      await expect(model.doGenerate({ prompt: [] })).rejects.toMatchObject({
        message: "Simulated outage of claude-haiku-5-5",
        statusCode: 503,
        isRetryable: true,
      });
    },
  );

  it("lists the names it takes when it doesn't know one", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "a");
    vi.stubEnv("OUTAGE", "gemini");

    expect(() => languageModel("anthropic", "claude-haiku-5-5")).toThrow(
      /"gemini".*anthropic.*claude-sonnet-5-5.*openai/,
    );
  });

  it("does nothing in production", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "a");
    vi.stubEnv("OUTAGE", "anthropic");
    vi.stubEnv("VERCEL_ENV", "production");
    const fetch = vi.fn().mockRejectedValue(new Error("reached the network"));
    vi.stubGlobal("fetch", fetch);

    const model = languageModel("anthropic", "claude-haiku-5-5");
    await expect(model.doGenerate({ prompt: [] })).rejects.toThrow();

    expect(fetch).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});

it("asks OpenAI not to store what it receives", async () => {
  vi.stubEnv("OPENAI_API_KEY", "o");
  const fetch = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetch);
  const model = languageModel("openai", "gpt-5.5");

  await generateText({ model, prompt: "Hello", maxRetries: 0 }).catch(() => {});

  expect(JSON.parse(fetch.mock.calls[0][1].body).store).toBe(false);
});

describe("withFallback", () => {
  function failing(statusCode: number) {
    const fail = async () => {
      throw new APICallError({
        message: `status ${statusCode}`,
        url: "",
        requestBodyValues: {},
        statusCode,
      });
    };
    return new MockLanguageModelV4({ doGenerate: fail, doStream: fail });
  }

  const ask = (...models: Parameters<typeof withFallback>[0]) =>
    generateText({
      model: withFallback(models),
      prompt: "Hello",
      maxRetries: 0,
    });

  it.each([503, 429])("asks the next model after a %i", async (status) => {
    const { text } = await ask(failing(status), mockTextModel("Hi"));

    expect(text).toBe("Hi");
  });

  it("streams from the next model", async () => {
    const model = withFallback([failing(503), mockModel(textStep(["Hi"]))]);

    expect(await streamText({ model, prompt: "Hello" }).text).toBe("Hi");
  });

  it("stops at a 400", async () => {
    const next = mockTextModel("Hi");

    await expect(ask(failing(400), next)).rejects.toThrow("status 400");
    expect(next.doGenerateCalls).toHaveLength(0);
  });

  it("stays with a model whose stream has started", async () => {
    const next = mockModel(textStep(["Hi"]));
    const [start, delta] = textStep(["Hel"]);
    const error = new Error("cut off");
    const cutOff = mockModel([start, delta, { type: "error", error }]);
    const { stream } = streamText({
      model: withFallback([cutOff, next]),
      prompt: "Hello",
      onError: () => {},
    });

    const types: string[] = [];
    for await (const { type } of stream) types.push(type);

    expect(types).toContain("error");
    expect(next.doStreamCalls).toHaveLength(0);
  });

  it("reports the outage when the next model is set up wrong", async () => {
    await expect(ask(failing(503), failing(401))).rejects.toThrow("status 503");
  });
});
