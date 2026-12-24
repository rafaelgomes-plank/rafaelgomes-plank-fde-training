import { readFileSync } from "node:fs";

import {
  InputGuardrailTripwireTriggered,
  type ModelRequest,
  type ModelResponse,
  Usage,
} from "@openai/agents";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { runOpenAI } from "@/lib/frameworks/openai";
import { maxSteps } from "@/lib/frameworks/researcher";

beforeEach(() => {
  vi.stubEnv("VOYAGE_API_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const REFUNDS = "knowledge://policies/refunds";
const FACT = "Support agents approve refunds up to 100.";
const REPORT = "No, the limit is 100 [Refunds].";
const question = "Can a support agent approve a 250 refund alone?";
const topics: string[] = JSON.parse(
  readFileSync("content/eval/topics.json", "utf8"),
);

type Turn = string | [name: string, input: object] | Error;

const read: Turn = ["read_url", { url: REFUNDS }];
const save: Turn = ["save_finding", { text: FACT, source: REFUNDS }];
const handOff: Turn = ["transfer_to_Writer", {}];

function outputOf(turn: string | [string, object], n: number) {
  if (typeof turn === "string") {
    return {
      type: "message" as const,
      role: "assistant" as const,
      status: "completed" as const,
      content: [{ type: "output_text" as const, text: turn }],
    };
  }
  const [name, input] = turn;
  return {
    type: "function_call" as const,
    callId: `call_${n}`,
    name,
    status: "completed" as const,
    arguments: JSON.stringify(input),
  };
}

// Answers each model call with the next turn, and repeats the last one.
function scripted(turns: Turn[]) {
  const requests: ModelRequest[] = [];
  const getResponse = async (request: ModelRequest): Promise<ModelResponse> => {
    requests.push(request);
    const turn = turns[Math.min(requests.length, turns.length) - 1];
    if (turn instanceof Error) throw turn;
    return {
      usage: new Usage({ inputTokens: 10, outputTokens: 1 }),
      output: [outputOf(turn, requests.length)],
    };
  };
  const getStreamedResponse = () => {
    throw new Error("Not streamed");
  };
  const modelProvider = {
    getModel: () => ({ getResponse, getStreamedResponse }),
  };
  const run = (asked: string) =>
    runOpenAI(asked, { web: false, modelProvider });
  return { run, requests };
}

it.each(["What is the capital of France?", "Which countries share a border?"])(
  "refuses %j before it calls a model",
  async (asked) => {
    const { run, requests } = scripted(["Done."]);

    await expect(run(asked)).rejects.toThrow(InputGuardrailTripwireTriggered);
    expect(requests).toHaveLength(0);
  },
);

it.each([...topics, "When do DELIVERIES arrive?"])(
  "accepts %j",
  async (asked) => {
    const { run, requests } = scripted(["Done."]);

    await run(asked);

    expect(requests).toHaveLength(1);
  },
);

it("hands off to the Writer, which writes again after a refusal", async () => {
  const { run, requests } = scripted([
    read,
    save,
    handOff,
    ["write_report", { report: "No, the limit is 100." }],
    ["write_report", { report: REPORT }],
  ]);

  const result = await run(question);

  const toolNames = requests.map(({ tools }) => tools.map((t) => t.name));
  const research = ["web_search", "read_url", "save_finding"];
  expect(toolNames).toEqual([
    research,
    research,
    research,
    ["write_report"],
    ["write_report"],
  ]);
  expect(requests.at(-1)?.modelSettings.toolChoice).toBe("write_report");
  for (const { modelSettings, tracing } of requests) {
    expect(modelSettings.store).toBe(false);
    expect(tracing).toBe(false);
  }
  expect(result).toMatchObject({
    stopped: "answered",
    report: REPORT,
    toolCalls: 4,
    usage: { input_tokens: 50, output_tokens: 5 },
  });
});

it("goes on when the Researcher calls a tool it doesn't have", async () => {
  const write: Turn = ["write_report", { report: REPORT }];
  const { run } = scripted([read, save, write, handOff, write]);

  expect((await run(question)).report).toBe(REPORT);
});

it("returns its findings and no report at the limit", async () => {
  const { run, requests } = scripted([read, save, read]);

  const result = await run(question);

  expect(requests).toHaveLength(maxSteps);
  expect(result.stopped).toBe("steps");
  expect(result.findings).toHaveLength(1);
  expect(result.report).toBeUndefined();
});

it("throws when a model call fails", async () => {
  const { run } = scripted([read, save, new Error("overloaded")]);

  await expect(run(question)).rejects.toThrow("overloaded");
});
