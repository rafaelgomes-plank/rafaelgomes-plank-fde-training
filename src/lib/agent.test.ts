import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { type AgentRun, runAgent } from "@/lib/agent";
import { scriptedModel } from "@/lib/chat-test-utils";
import type { ToolCall } from "@/lib/providers";
import { tool, type ToolContext } from "@/lib/tool";

const never = () => new Promise<never>(() => {});

let stuckSignal: ToolContext["signal"];

const echo = tool({
  name: "echo",
  description: "Repeats the text.",
  input: z.object({ text: z.string() }),
  run: async ({ text }) => ({ ok: true, output: `echo: ${text}` }),
});

const broken = tool({
  name: "broken",
  description: "Always fails.",
  input: z.object({}),
  run: async () => {
    throw new Error("disk on fire");
  },
});

const stuck = tool({
  name: "stuck",
  description: "Never answers.",
  input: z.object({}),
  run: (_, context) => {
    stuckSignal = context?.signal;
    return never();
  },
});

const finish = tool({
  name: "finish",
  description: "Ends the task.",
  input: z.object({ answer: z.string() }),
  run: async ({ answer }) => ({ ok: true, output: answer }),
});

function run(
  model: ReturnType<typeof scriptedModel>,
  limits?: AgentRun["limits"],
) {
  const thoughts: string[] = [];
  const calls: ToolCall[] = [];
  const result = runAgent({
    model,
    system: "Be useful.",
    task: "Do it.",
    tools: [echo, broken, stuck, finish],
    done: "finish",
    limits,
    on: {
      thought: (text) => thoughts.push(text),
      tool: (call) => calls.push(call),
    },
  });
  return { result, thoughts, calls };
}

// The messages the model got on its nth call, without the system prompt.
function sent(model: ReturnType<typeof scriptedModel>, call: number) {
  const { prompt } = model.doGenerateCalls[call - 1];
  return prompt.filter(({ role }) => role !== "system");
}

describe("runAgent", () => {
  it("sends a tool's result back, then ends on the done tool", async () => {
    const model = scriptedModel(
      { text: "Let me repeat it.", calls: [["echo", { text: "hi" }]] },
      { calls: [["finish", { answer: "All done." }]] },
    );
    const { result, thoughts, calls } = run(model);

    expect(await result).toEqual({
      stopped: "answered",
      answer: "All done.",
      steps: 2,
      usage: { input_tokens: 20, output_tokens: 10 },
    });
    expect(thoughts).toEqual(["Let me repeat it."]);
    expect(calls).toEqual([
      {
        name: "echo",
        input: { text: "hi" },
        result: { ok: true, output: "echo: hi" },
      },
      {
        name: "finish",
        input: { answer: "All done." },
        result: { ok: true, output: "All done." },
      },
    ]);
    expect(sent(model, 2).map(({ role }) => role)).toEqual([
      "user",
      "assistant",
      "tool",
    ]);
    expect(sent(model, 2)[2].content).toEqual([
      expect.objectContaining({
        toolCallId: "call_1_1",
        output: { type: "text", value: "echo: hi" },
      }),
    ]);
  });

  it("ends on an answer in text, without reporting it as a thought", async () => {
    const { result, thoughts } = run(scriptedModel({ text: "It's 4." }));

    expect(await result).toMatchObject({
      stopped: "answered",
      answer: "It's 4.",
    });
    expect(thoughts).toEqual([]);
  });

  it("answers failed, unknown and invalid calls once each, as errors, and goes on", async () => {
    const model = scriptedModel(
      {
        calls: [
          ["echo", { text: "hi" }],
          ["broken", {}],
          ["missing", {}],
          ["echo", { text: 1 }],
        ],
      },
      { calls: [["finish", { answer: "Recovered." }]] },
    );
    const { result, calls } = run(model);

    expect(await result).toMatchObject({ answer: "Recovered." });
    // Reported as each one finishes, so in no fixed order.
    const outcomes = calls.map(({ name, result }) => `${name} ${result.ok}`);
    expect(outcomes.sort()).toEqual([
      "broken false",
      "echo false",
      "echo true",
      "finish true",
      "missing false",
    ]);
    const messages = sent(model, 2);
    expect(messages.map(({ role }) => role)).toEqual([
      "user",
      "assistant",
      "tool",
    ]);
    expect(messages[2].content).toEqual([
      expect.objectContaining({ output: { type: "text", value: "echo: hi" } }),
      expect.objectContaining({
        output: { type: "error-text", value: "broken failed: disk on fire" },
      }),
      expect.objectContaining({
        output: { type: "error-text", value: 'Unknown tool "missing"' },
      }),
      expect.objectContaining({
        toolCallId: "call_1_4",
        output: {
          type: "error-text",
          value: expect.stringContaining("Invalid input"),
        },
      }),
    ]);
  });

  it("goes on when the done tool itself is called with invalid input", async () => {
    const { result } = run(
      scriptedModel(
        { calls: [["finish", {}]] },
        { calls: [["finish", { answer: "Now valid." }]] },
      ),
    );

    expect(await result).toMatchObject({ answer: "Now valid." });
  });

  it("stops at the step limit, after running the last step's tools", async () => {
    const step = {
      calls: [["echo", { text: "again" }]] as [string, unknown][],
    };
    const model = scriptedModel(step, step, step);
    const { result, calls } = run(model, { steps: 2 });

    expect(await result).toEqual({
      stopped: "steps",
      steps: 2,
      usage: { input_tokens: 20, output_tokens: 10 },
    });
    expect(model.doGenerateCalls).toHaveLength(2);
    expect(calls).toHaveLength(2);
  });

  it("makes at most 15 model calls by default", async () => {
    const step = {
      calls: [["echo", { text: "again" }]] as [string, unknown][],
    };
    const model = scriptedModel(...Array(20).fill(step));

    expect(await run(model).result).toMatchObject({ stopped: "steps" });
    expect(model.doGenerateCalls).toHaveLength(15);
  });

  // claude-haiku-5-5 costs $0.10 per million input tokens.
  it("stops once the model calls reach the dollar limit", async () => {
    const step = {
      calls: [["echo", { text: "again" }]] as [string, unknown][],
      tokens: { input: 600_000, output: 0 },
    };
    const model = scriptedModel(step, step, step);

    expect(await run(model, { dollars: 0.1 }).result).toEqual({
      stopped: "dollars",
      steps: 2,
      usage: { input_tokens: 1_200_000, output_tokens: 0 },
    });
    expect(model.doGenerateCalls).toHaveLength(2);
  });

  it("keeps an answer whose own call crosses the dollar limit", async () => {
    const { result } = run(
      scriptedModel({
        calls: [["finish", { answer: "Just in time." }]],
        tokens: { input: 2_000_000, output: 0 },
      }),
      { dollars: 0.1 },
    );

    expect(await result).toMatchObject({
      stopped: "answered",
      answer: "Just in time.",
    });
  });

  it("aborts a slow model call at the time limit", async () => {
    let signal: AbortSignal | undefined;
    const model = scriptedModel(
      { calls: [["echo", { text: "hi" }]] },
      ({ abortSignal }) => {
        signal = abortSignal;
        return never();
      },
    );

    expect(await run(model, { seconds: 0.05 }).result).toEqual({
      stopped: "time",
      steps: 1,
      usage: { input_tokens: 10, output_tokens: 5 },
    });
    expect(signal?.aborted).toBe(true);
  });

  it("stops waiting for a slow tool at the time limit and tells it to stop", async () => {
    const model = scriptedModel({ calls: [["stuck", {}]] });
    const { result, calls } = run(model, { seconds: 0.05 });

    expect(await result).toMatchObject({ stopped: "time" });
    expect(stuckSignal?.aborted).toBe(true);
    expect(calls).toEqual([
      {
        name: "stuck",
        input: {},
        result: { ok: false, error: "stuck ran past the time limit" },
      },
    ]);
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("keeps an answer when a slow tool in the same step runs out of time", async () => {
    const { result } = run(
      scriptedModel({
        calls: [
          ["stuck", {}],
          ["finish", { answer: "Enough." }],
        ],
      }),
      { seconds: 0.05 },
    );

    expect(await result).toMatchObject({
      stopped: "answered",
      answer: "Enough.",
    });
  });

  it("ends as an error, with the tokens so far, when a model call fails", async () => {
    const { result } = run(
      scriptedModel({ calls: [["echo", { text: "hi" }]] }, () => {
        throw new Error("overloaded");
      }),
    );

    expect(await result).toEqual({
      stopped: "error",
      error: "overloaded",
      steps: 1,
      usage: { input_tokens: 10, output_tokens: 5 },
    });
  });

  it.each([
    [
      "a reply cut off at the token cap",
      { text: "Half an ans", reason: "length" as const },
      "The model's reply was cut off at 4096 tokens.",
    ],
    ["an empty reply", {}, "The model sent an empty reply (stop)."],
  ])("ends as an error on %s", async (_, reply, error) => {
    expect(await run(scriptedModel(reply)).result).toMatchObject({
      stopped: "error",
      error,
    });
  });

  it("runs a model with no price, without a dollar limit", async () => {
    const step = {
      calls: [["echo", { text: "again" }]] as [string, unknown][],
      tokens: { input: 9_000_000, output: 0 },
    };
    const model = scriptedModel(step, step, { text: "Hi" });
    vi.spyOn(model, "modelId", "get").mockReturnValue("unknown");

    expect(await run(model).result).toMatchObject({ answer: "Hi", steps: 3 });
  });

  it("counts the tokens its tools spend, also toward the dollar limit", async () => {
    const costly = tool({
      name: "costly",
      description: "Calls the model itself.",
      input: z.object({}),
      run: async (_, context) => {
        context?.spend?.({ input_tokens: 1_000_000, output_tokens: 1 });
        return { ok: true, output: "done" };
      },
    });
    const result = await runAgent({
      model: scriptedModel({ calls: [["costly", {}]] }),
      system: "Be useful.",
      task: "Do it.",
      tools: [costly],
      limits: { dollars: 0.1 },
      on: { thought: () => {}, tool: () => {} },
    });

    expect(result).toMatchObject({
      stopped: "dollars",
      usage: { input_tokens: 1_000_010, output_tokens: 6 },
    });
  });

  it("stops when the signal it got is aborted, before or during the run", async () => {
    const start = (signal: AbortSignal) =>
      runAgent({
        model: scriptedModel({ calls: [["stuck", {}]] }),
        system: "Be useful.",
        task: "Do it.",
        tools: [stuck],
        signal,
        on: { thought: () => {}, tool: () => {} },
      });
    const controller = new AbortController();
    const during = start(controller.signal);
    setTimeout(() => controller.abort(), 20);

    expect(await during).toMatchObject({ stopped: "time", steps: 1 });
    expect(stuckSignal?.aborted).toBe(true);
    expect(await start(AbortSignal.abort())).toMatchObject({
      stopped: "time",
      steps: 0,
    });
  });
});
