import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { ChatAnthropic } from "@langchain/anthropic";
import { type BaseCheckpointSaver, MemorySaver } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { openCheckpointer, researchGraph } from "@/lib/frameworks/langgraph";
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
const run = { configurable: { thread_id: "run" } };

type Call = [name: string, input: Record<string, string>];
type Turn = string | Call[] | Error;
type Request = { messages: { role: string }[]; tool_choice?: unknown };

const read: Call = ["read_url", { url: REFUNDS }];
const save: Call = ["save_finding", { text: FACT, source: REFUNDS }];
const write: Call = ["write_report", { report: REPORT }];

// Answers each API request with the next turn. An error is a failed request.
function scripted(turns: Turn[]) {
  const requests: Request[] = [];
  const reply = (turn: Turn) => {
    if (turn instanceof Error) {
      const error = { type: "invalid_request_error", message: turn.message };
      return Response.json({ type: "error", error }, { status: 400 });
    }
    const n = requests.length;
    const content =
      typeof turn === "string"
        ? [{ type: "text", text: turn }]
        : turn.map(([name, input], i) => {
            return { type: "tool_use", id: `call_${n}_${i}`, name, input };
          });
    return Response.json({
      id: `msg_${n}`,
      type: "message",
      role: "assistant",
      model: "claude-haiku-5-5",
      content,
      stop_reason: typeof turn === "string" ? "end_turn" : "tool_use",
      usage: { input_tokens: 10, output_tokens: 1 },
    });
  };
  const model = new ChatAnthropic({
    model: "claude-haiku-5-5",
    apiKey: "test-key",
    clientOptions: {
      fetch: async (_url, init) => {
        requests.push(JSON.parse(String(init?.body)));
        return reply(turns[requests.length - 1]);
      },
    },
  });
  return { model, requests };
}

function graphOf(checkpointer: BaseCheckpointSaver, turns: Turn[]) {
  const { model, requests } = scripted(turns);
  const graph = researchGraph({ checkpointer, model, web: false });
  return { graph, requests };
}

it("continues a crashed run from its last saved step", async () => {
  const { graph, requests } = graphOf(new MemorySaver(), [
    "1. Read the refund policy.",
    [read],
    [save],
    new Error("crash"),
    "I have what I need.",
    [write],
  ]);

  await expect(graph.invoke({ question }, run)).rejects.toThrow("crash");
  const saved = await graph.getState(run);
  expect(saved.values.findings).toHaveLength(1);
  expect(saved.next).toEqual(["research"]);

  const state = await graph.invoke(null, run);

  expect(state.findings).toEqual([
    { text: FACT, source: { title: "Refunds", address: REFUNDS } },
  ]);
  expect(state.report).toBe(REPORT);
  expect(state.modelCalls).toBe(5);
  expect(state.usage).toMatchObject({ input_tokens: 50, output_tokens: 5 });
  expect(requests.map((r) => r.messages.at(-1)?.role)).not.toContain(
    "assistant",
  );
  expect(requests.at(-1)?.tool_choice).toMatchObject({ name: "write_report" });
});

it("returns its findings and no report at the limit", async () => {
  const searches = Array.from({ length: maxSteps }, (): Turn => [read]);
  const { graph, requests } = graphOf(new MemorySaver(), [
    "1. Read the refund policy.",
    [read],
    [save],
    ...searches,
  ]);

  const state = await graph.invoke({ question }, run);

  expect(requests).toHaveLength(maxSteps);
  expect(state.findings).toHaveLength(1);
  expect(state.report).toBeUndefined();
});

it("continues a run from Postgres over a new connection", async () => {
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, port: 0, maxConnections: 10 });
  await socket.start();
  vi.stubEnv(
    "DATABASE_URL",
    `postgres://postgres@${socket.getServerConn()}/workbot`,
  );
  const connect = async () => (await openCheckpointer()) as PostgresSaver;
  try {
    const first = await connect();
    const crashing = graphOf(first, ["Plan.", [read], [save], new Error("no")]);
    await expect(crashing.graph.invoke({ question }, run)).rejects.toThrow();
    await first.end();

    const second = await connect();
    const { graph } = graphOf(second, ["Done.", [write]]);
    const state = await graph.invoke(null, run);
    await second.end();

    expect(state.findings).toHaveLength(1);
    expect(state.report).toBe(REPORT);
  } finally {
    await socket.stop();
    await db.close();
  }
});
