import { simulateReadableStream, type UIMessageChunk } from "ai";
import { MockLanguageModelV4 } from "ai/test";

type Step = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>;
type Part = Step["stream"] extends ReadableStream<infer P> ? P : never;
type Reason = Extract<Part, { type: "finish" }>["finishReason"]["unified"];

function finish(reason: Reason): Extract<Part, { type: "finish" }> {
  return {
    type: "finish",
    finishReason: { unified: reason, raw: undefined },
    usage: {
      inputTokens: {
        total: 3,
        noCache: 3,
        cacheRead: undefined,
        cacheWrite: undefined,
      },
      outputTokens: { total: 5, text: 5, reasoning: undefined },
    },
  };
}

export function textStep(deltas: string[], reason: Reason = "stop"): Part[] {
  return [
    { type: "text-start", id: "t" },
    ...deltas.map((delta): Part => ({ type: "text-delta", id: "t", delta })),
    { type: "text-end", id: "t" },
    finish(reason),
  ];
}

export function toolStep(toolName: string, input: unknown): Part[] {
  return [
    {
      type: "tool-call",
      toolCallId: crypto.randomUUID(),
      toolName,
      input: JSON.stringify(input),
    },
    finish("tool-calls"),
  ];
}

// Plays one step per model call, repeating the last.
export function mockModel(...steps: Part[][]) {
  let call = 0;
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: steps[Math.min(call++, steps.length - 1)],
      }),
    }),
  });
}

// Answers every generateText call with this text, and records each prompt.
export function mockTextModel(text: string, prompts: string[] = []) {
  return new MockLanguageModelV4({
    doGenerate: async ({ prompt }) => {
      prompts.push(JSON.stringify(prompt));
      const { finishReason, usage } = finish("stop");
      return {
        content: [{ type: "text", text }],
        finishReason,
        usage,
        warnings: [],
      };
    },
  });
}

// Answers every generateText call with this value as JSON.
export function mockObjectModel(value: unknown) {
  return mockTextModel(JSON.stringify(value));
}

// The chunks of a UI message stream response, without the closing [DONE].
export async function readChunks(
  response: Response,
): Promise<UIMessageChunk[]> {
  return (await response.text())
    .split("\n")
    .filter((line) => line.startsWith("data: ") && line !== "data: [DONE]")
    .map((line) => JSON.parse(line.slice("data: ".length)));
}
