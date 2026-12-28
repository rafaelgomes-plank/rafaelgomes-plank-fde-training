import { generateText, simulateReadableStream, streamText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it } from "vitest";

import { query } from "@/lib/db";
import { withFallback } from "@/lib/models";
import { clearTraces } from "@/lib/test-db";
import {
  fallbacks,
  recordTrace,
  SimulatedOutage,
  traced,
  type TraceRow,
  traceSummary,
  withTrace,
} from "@/lib/tracing";

type Step = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>;
type Part = Step["stream"] extends ReadableStream<infer P> ? P : never;
type Finish = Extract<Part, { type: "finish" }>;

// 500 uncached at $0.10, 400 read at $0.01, 100 written at $0.125, 200 out at $0.50.
const HAIKU_DOLLARS = 0.0001665;

const usage: Finish["usage"] = {
  inputTokens: { total: 1000, noCache: 500, cacheRead: 400, cacheWrite: 100 },
  outputTokens: { total: 200, text: 200, reasoning: undefined },
};
const finishReason: Finish["finishReason"] = {
  unified: "stop",
  raw: undefined,
};

function haiku(options: ConstructorParameters<typeof MockLanguageModelV4>[0]) {
  return traced(
    new MockLanguageModelV4({ modelId: "claude-haiku-5-5", ...options }),
  );
}

const visitor = { tenant: "visitor-1", name: "chat" };

async function traces() {
  return query<TraceRow>(
    `SELECT tenant, name, prompt, model, input, output, cached, dollars, ok, error
     FROM traces ORDER BY seq`,
  );
}

beforeEach(async () => {
  await clearTraces();
});

describe("traced", () => {
  it("records a call and a stream with tenant, tokens, cached tokens and dollars", async () => {
    const model = haiku({
      doGenerate: async () => ({
        content: [{ type: "text", text: "Hi" }],
        finishReason,
        usage,
        warnings: [],
      }),
      doStream: async () => ({
        stream: simulateReadableStream<Part>({
          chunks: [
            { type: "text-start", id: "t" },
            { type: "text-delta", id: "t", delta: "Hi" },
            { type: "text-end", id: "t" },
            { type: "finish", finishReason, usage },
          ],
        }),
      }),
    });

    await withTrace(visitor, async () => {
      await generateText({ model, prompt: "Hello" });
      await streamText({ model, prompt: "Hello" }).text;
    });

    const row = {
      tenant: "visitor-1",
      name: "chat",
      prompt: "",
      model: "claude-haiku-5-5",
      input: 1000,
      output: 200,
      cached: 400,
      dollars: expect.closeTo(HAIKU_DOLLARS, 12),
      ok: true,
      error: null,
    };
    expect(await traces()).toEqual([row, row]);
  });

  it("records a failing call as failed and still throws its error", async () => {
    const model = haiku({
      doGenerate: async () => {
        throw new Error("overloaded");
      },
    });

    await expect(
      withTrace(visitor, () =>
        generateText({ model, prompt: "Hello", maxRetries: 0 }),
      ),
    ).rejects.toThrow("overloaded");

    expect(await traces()).toMatchObject([
      {
        tenant: "visitor-1",
        input: 0,
        dollars: 0,
        ok: false,
        error: "Error",
      },
    ]);
  });

  it("names a simulated outage, then the model that answered", async () => {
    const down = haiku({
      doGenerate: async () => {
        throw new SimulatedOutage("claude-haiku-5-5");
      },
    });
    const next = traced(
      new MockLanguageModelV4({
        modelId: "gpt-5.4-mini",
        doGenerate: async () => ({
          content: [{ type: "text", text: "Hi" }],
          finishReason,
          usage,
          warnings: [],
        }),
      }),
    );

    await withTrace(visitor, () =>
      generateText({ model: withFallback([down, next]), prompt: "Hello" }),
    );

    expect(await traces()).toMatchObject([
      {
        model: "claude-haiku-5-5",
        ok: false,
        error: "Simulated outage of claude-haiku-5-5",
      },
      // 1,000 in at $0.75 and 200 out at $4.50.
      { model: "gpt-5.4-mini", ok: true, dollars: 0.00165 },
    ]);
  });

  it("counts a fallback only when the next model answers", async () => {
    const named = (modelId: string, isDown: boolean) =>
      traced(
        new MockLanguageModelV4({
          modelId,
          doGenerate: async () => {
            if (isDown) throw new SimulatedOutage(modelId);
            return {
              content: [{ type: "text", text: "Hi" }],
              ...{ finishReason, usage, warnings: [] },
            };
          },
        }),
      );
    const ask = (isFirstDown: boolean, isNextDown: boolean) =>
      withTrace(visitor, () =>
        generateText({
          model: withFallback([
            named("claude-haiku-5-5", isFirstDown),
            named("gpt-5.4-mini", isNextDown),
          ]),
          prompt: "Hello",
          maxRetries: 0,
        }),
      );

    await ask(true, false);
    await ask(false, false);
    await expect(ask(true, true)).rejects.toThrow("Simulated outage");

    expect(await fallbacks(24)).toEqual([
      { stoodInFor: "claude-haiku-5-5", model: "gpt-5.4-mini", calls: 1 },
    ]);
  });

  it.each(["AbortError", "ResponseAborted"])(
    "records a call stopped by %s before it answers as cancelled",
    async (name) => {
      const model = haiku({
        doStream: async () => {
          throw Object.assign(new Error("stopped"), { name });
        },
      });

      await expect(
        withTrace(visitor, () => model.doStream({ prompt: [] })),
      ).rejects.toThrow("stopped");

      expect(await traces()).toMatchObject([{ ok: false, error: "cancelled" }]);
    },
  );

  it("records a stream cancelled after its finish part as complete", async () => {
    const model = haiku({
      doStream: async () => ({
        stream: new ReadableStream<Part>({
          start(controller) {
            controller.enqueue({ type: "finish", finishReason, usage });
          },
        }),
      }),
    });

    const { stream } = await withTrace(visitor, () =>
      model.doStream({ prompt: [] }),
    );
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();

    expect(await traces()).toMatchObject([
      { tenant: "visitor-1", input: 1000, cached: 400, ok: true, error: null },
    ]);
  });

  it("records a stream cancelled before it ends as failed", async () => {
    const model = haiku({
      doStream: async () => ({
        stream: new ReadableStream<Part>({
          start(controller) {
            controller.enqueue({ type: "text-start", id: "t" });
          },
        }),
      }),
    });

    const { stream } = await withTrace(visitor, () =>
      model.doStream({ prompt: [] }),
    );
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();

    expect(await traces()).toMatchObject([
      { tenant: "visitor-1", ok: false, error: "cancelled" },
    ]);
  });
});

describe("traceSummary", () => {
  const call = {
    model: "claude-haiku-5-5",
    usage: { input_tokens: 10, output_tokens: 5 },
  };

  it("adds up the calls of the last hours", async () => {
    await recordTrace({
      ...call,
      tenant: "a",
      name: "chat",
      prompt: "workbot/system@1",
      dollars: 1,
      ms: 100,
    });
    await recordTrace({
      ...call,
      tenant: "a",
      name: "chat",
      prompt: "workbot/system@2",
      dollars: 2,
      ms: 200,
    });
    await recordTrace({
      ...call,
      usage: { ...call.usage, cache_read_tokens: 7 },
      tenant: "b",
      name: "intake",
      dollars: 4,
      ms: 300,
      error: "overloaded",
    });
    await recordTrace({
      ...call,
      tenant: "c",
      name: "chat",
      dollars: 8,
      ms: 400,
    });
    await query(
      `UPDATE traces SET created_at = now() - interval '25 hours' WHERE tenant = 'c'`,
    );

    const summary = await traceSummary(24);

    expect(summary).toMatchObject({
      calls: 3,
      errors: 1,
      dollars: 7,
      cached: 7,
      p50: 200,
      p95: 290,
      tenants: [
        { tenant: "b", calls: 1, dollars: 4 },
        { tenant: "a", calls: 2, dollars: 3 },
      ],
      prompts: [
        {
          prompt: "workbot/system@1",
          calls: 1,
          dollars: 1,
          p50: 100,
          p95: 100,
        },
        {
          prompt: "workbot/system@2",
          calls: 1,
          dollars: 2,
          p50: 200,
          p95: 200,
        },
      ],
    });
    expect(summary.latest.map(({ tenant, ok }) => [tenant, ok])).toEqual([
      ["b", false],
      ["a", true],
      ["a", true],
    ]);
  });
});
