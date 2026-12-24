import "server-only";

import { randomUUID } from "node:crypto";

import { ChatAnthropic } from "@langchain/anthropic";
import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from "@langchain/core/messages";
import {
  Annotation,
  type BaseCheckpointSaver,
  END,
  MemorySaver,
  MessagesAnnotation,
  START,
  StateGraph,
} from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";

import { getEnv } from "@/lib/env";
import {
  INSTRUCTIONS,
  maxSteps,
  type ResearcherResult,
  researcherResult,
} from "@/lib/frameworks/researcher";
import {
  type Finding,
  newNotebook,
  type Notebook,
  researchTools,
} from "@/lib/frameworks/tools";
import { addUsage, runTool, type Usage } from "@/lib/providers";

const MODEL = "claude-haiku-5-5";

const list = <T>() =>
  Annotation<T[]>({
    reducer: (saved, added) => [...saved, ...added],
    default: () => [],
  });

const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  question: Annotation<string>,
  openable: list<string>(),
  read: list<Notebook["read"][number]>(),
  findings: list<Finding>(),
  report: Annotation<string | undefined>,
  modelCalls: Annotation<number>({
    reducer: (total, more) => total + more,
    default: () => 0,
  }),
  usage: Annotation<Usage>({
    reducer: (total, call) => {
      const sum = structuredClone(total);
      addUsage(sum, call);
      return sum;
    },
    default: () => ({ input_tokens: 0, output_tokens: 0 }),
  }),
});

type ResearchState = typeof State.State;

type GraphOptions = {
  checkpointer: BaseCheckpointSaver;
  model?: ChatAnthropic;
  web?: boolean;
};

const haiku = () =>
  new ChatAnthropic({
    model: MODEL,
    apiKey: getEnv().ANTHROPIC_API_KEY,
    maxTokens: 16_000,
  });

const isOver = ({ report, modelCalls }: ResearchState) =>
  report !== undefined || modelCalls >= maxSteps;

export function researchGraph({
  checkpointer,
  model = haiku(),
  web,
}: GraphOptions) {
  const tools = researchTools(newNotebook(""), { web }).map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: { ...t.inputSchema, type: "object" as const },
  }));
  const researcher = model.bindTools(tools);
  // Another tool list would make the saved thinking invalid.
  const writer = model.bindTools(tools, { tool_choice: "write_report" });

  async function ask(asked: typeof researcher, messages: BaseMessage[]) {
    const system = new SystemMessage(INSTRUCTIONS);
    const reply = await asked.invoke([system, ...messages], {
      cache_control: { type: "ephemeral" },
    });
    const used = reply.usage_metadata;
    const usage: Usage = {
      input_tokens: used?.input_tokens ?? 0,
      output_tokens: used?.output_tokens ?? 0,
      cache_read_tokens: used?.input_token_details?.cache_read,
      cache_write_tokens: used?.input_token_details?.cache_creation,
    };
    return { reply, spent: { modelCalls: 1, usage } };
  }

  async function runCalls(state: ResearchState, { tool_calls }: AIMessage) {
    const { openable, read, findings, report } = state;
    const notebook = structuredClone({ openable, read, findings, report });
    const run = researchTools(notebook, { web });
    const messages = await Promise.all(
      (tool_calls ?? []).map(async ({ id = "", name, args }) => {
        const result = await runTool(run, name, args);
        return new ToolMessage({
          tool_call_id: id,
          content: result.ok ? result.output : result.error,
          status: result.ok ? "success" : "error",
        });
      }),
    );
    return {
      messages,
      openable: notebook.openable.slice(openable.length),
      read: notebook.read.slice(read.length),
      findings: notebook.findings.slice(findings.length),
      report: notebook.report,
    };
  }

  const graph = new StateGraph(State)
    .addNode("plan", async ({ question }) => {
      const { reply, spent } = await ask(model, [
        new HumanMessage(
          `${question}\n\nFirst, plan the research in at most 5 short steps. Don't answer yet.`,
        ),
      ]);
      const planned = `${question}\n\nFollow this plan:\n${reply.text}`;
      return {
        ...newNotebook(question),
        ...spent,
        messages: [new HumanMessage(planned)],
      };
    })
    .addNode("research", async ({ messages }) => {
      const { reply, spent } = await ask(researcher, messages);
      return { ...spent, messages: [reply] };
    })
    .addNode("tools", (state) =>
      runCalls(state, state.messages.at(-1) as AIMessage),
    )
    .addNode("write", async (state) => {
      const request = new HumanMessage("Write the report with write_report.");
      const { reply, spent } = await ask(writer, [...state.messages, request]);
      const ran = await runCalls(state, reply);
      return { ...ran, ...spent, messages: [request, reply, ...ran.messages] };
    })
    .addEdge(START, "plan")
    .addEdge("plan", "research")
    .addConditionalEdges(
      "research",
      (state) => {
        const last = state.messages.at(-1) as AIMessage;
        if (last.tool_calls?.length) return "tools";
        return isOver(state) ? END : "write";
      },
      ["tools", "write", END],
    )
    .addConditionalEdges(
      "tools",
      (state) => (isOver(state) ? END : "research"),
      ["research", END],
    )
    .addConditionalEdges(
      "write",
      (state) => {
        const calledNothing = AIMessage.isInstance(state.messages.at(-1));
        return isOver(state) || calledNothing ? END : "write";
      },
      ["write", END],
    )
    .compile({ checkpointer });

  // Each model call takes up to 2 graph steps, so maxSteps stops the run first.
  return graph.withConfig({ recursionLimit: 2 * maxSteps + 1 });
}

export async function openCheckpointer() {
  const url = getEnv().DATABASE_URL ?? "";
  if (!/^postgres(ql)?:\/\//.test(url)) return new MemorySaver();
  const saver = PostgresSaver.fromConnString(url);
  await saver.setup();
  return saver;
}

export async function runLangGraph(
  question: string,
  { web }: { web?: boolean } = {},
): Promise<ResearcherResult> {
  const started = performance.now();
  const checkpointer = await openCheckpointer();
  try {
    const state = await researchGraph({ checkpointer, web }).invoke(
      { question },
      { configurable: { thread_id: randomUUID() } },
    );
    return researcherResult({
      notebook: state,
      model: MODEL,
      usage: state.usage,
      toolCalls: state.messages.filter((m) => ToolMessage.isInstance(m)).length,
      ms: performance.now() - started,
      reachedLimit: state.modelCalls >= maxSteps,
    });
  } finally {
    if (checkpointer instanceof PostgresSaver) await checkpointer.end();
  }
}
