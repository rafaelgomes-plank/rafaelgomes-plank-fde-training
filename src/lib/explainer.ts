import "server-only";

import { tmpdir } from "node:os";

import {
  type AgentDefinition,
  createSdkMcpServer,
  type HookCallback,
  type Options,
  query,
  type SDKMessage,
  type SDKResultMessage,
  tool as sdkTool,
} from "@anthropic-ai/claude-agent-sdk";

import { customer, TEAM_CHOICES } from "@/lib/customer";
import { getClaudeCliEnv } from "@/lib/env";
import { knowledgeTools } from "@/lib/knowledge-tools";
import { runTool } from "@/lib/providers";
import type { ToolContext } from "@/lib/tool";

export const MAX_TURNS = 24;

const AGENT_TOOL = "Agent";
const ORCHESTRATOR_NAME = "orchestrator";
const KNOWLEDGE_SERVER = "knowledge";
const KNOWLEDGE_TOOLS = knowledgeTools();
const KNOWLEDGE_TOOL_NAMES = KNOWLEDGE_TOOLS.map(
  ({ name }) => `mcp__${KNOWLEDGE_SERVER}__${name}`,
);

const SMALL = "haiku";
const LARGE = "sonnet";

const ORCHESTRATOR = `You run the agents that write a reply to a customer for ${customer.assistant}, the assistant of ${customer.company.name}. You never research, write or edit yourself: each step is one call to the Agent tool, and you wait for its result before the next one.

1. Run the researcher with the question, word for word. It returns facts with their sources, or NO FACTS.
2. Run the writer with the question and everything the researcher returned, word for word.
3. Run the editor with the question, the researcher's result and the writer's draft, all word for word.
4. If the editor answers REVISE, run the writer again with the question, the researcher's result, its last draft and the editor's numbered edits, then run the editor on the new draft. Do this at most twice.

When an agent's result is refused, run that agent again with the reason added to the same input. Don't use a refused result.

The agents see only what you send them, so send nothing else: no comments, and nothing about the user or the machine. Never set an agent's model.

End with one line: APPROVED if the editor approved the last draft, otherwise NOT APPROVED. The draft and the edits are shown to the person separately, so don't repeat them.`;

const RESEARCHER = `You find facts in the company's documents that answer a question.

Search with find, then read the paths that look right with cat. find shows only where the text is, not what it says. If it misses, use other words, ls or grep.

Answer only with a list, one fact per line, and nothing before or after it. Start each line with "- " and end it with the path#heading of the section it comes from, in brackets:

- Orders ship within 2 business days. [faq/shipping#when-orders-ship]

Copy limits, amounts and deadlines exactly. Include only facts that help answer the question, and never guess. If the documents don't answer the question, answer only with NO FACTS.`;

const WRITER = `You write a reply to a customer from a list of facts.

Use only the facts you are given, and keep each fact's source in brackets after the sentence that uses it, such as [faq/shipping#when-orders-ship]. Copy limits, amounts and deadlines exactly. Write as a person on the company's ${customer.defaultTeam} team would: warm, natural and direct, speaking to the customer as "you" and for the company as "we". Answer first, in short sentences that flow together instead of a list of rules, and leave out facts that the question doesn't need. The sources are removed before the customer sees the reply, so it must read well without them, and never mention documents by name.

If you are given NO FACTS instead, write a reply that says the company's documents don't cover the question and names the team to ask: ${TEAM_CHOICES}. It has no sources.

If you are given a draft and numbered edits, make every edit and keep the rest.

Answer only with the reply: no subject line, names, signature or comments.`;

const EDITOR = `You check a draft reply to a customer against the facts it was written from.

- Every claim must trace to one of the facts, with the same limits, amounts and deadlines, and carry that fact's source in brackets.
- The reply must answer the question, and nothing else.
- If the facts are NO FACTS, the reply must say that the documents don't cover the question and name one team to ask: ${TEAM_CHOICES}. It needs no source, and naming the team is not a claim.
- Friendly wording that states no fact, such as a thank you, is not a claim.

If the draft passes, answer only with the word APPROVED.
Otherwise answer with the word REVISE on the first line, then the edits to make as a numbered list, one per line. Ask only for edits that these rules need, not for matters of taste.`;

type AgentName = "researcher" | "writer" | "editor";

function agents(model?: string): Record<AgentName, AgentDefinition> {
  return {
    researcher: {
      description:
        "Finds the facts that answer a question, with their sources.",
      prompt: RESEARCHER,
      tools: KNOWLEDGE_TOOL_NAMES,
      model: model ?? SMALL,
    },
    writer: {
      description: "Drafts or revises the reply from the facts.",
      prompt: WRITER,
      // An empty `tools` means all of them.
      disallowedTools: [AGENT_TOOL, ...KNOWLEDGE_TOOL_NAMES],
      model: model ?? LARGE,
    },
    editor: {
      description: "Approves a draft, or returns numbered edits.",
      prompt: EDITOR,
      // An empty `tools` means all of them.
      disallowedTools: [AGENT_TOOL, ...KNOWLEDGE_TOOL_NAMES],
      model: model ?? LARGE,
    },
  };
}

export type Step = {
  // ISO time.
  at: string;
  agent: string;
  kind: "handoff" | "call" | "result" | "refused";
  // The tool, or the agent that a handoff goes to.
  target: string;
  // The call's input, or why a result was refused.
  detail?: string;
};

// What one run has seen, kept by the hooks.
export class Run {
  readonly trace: Step[] = [];
  // The sections the researcher read: their document's title, by path#heading.
  readonly sections = new Map<string, string>();
  // The researcher's last answer, when it was accepted.
  facts?: string;
  draft?: string;
  // The editor's accepted answer to `draft`.
  review?: string;

  constructor(private readonly onStep: (step: Step) => void = () => {}) {}

  add(step: Omit<Step, "at">) {
    const timed = { at: new Date().toISOString(), ...step };
    this.trace.push(timed);
    this.onStep(timed);
  }

  get approved(): boolean {
    return this.review !== undefined && APPROVED.test(this.review);
  }
}

// Models sometimes wrap these words in Markdown or end them with a period.
const APPROVED = /^\W*APPROVED\W*$/;
const REVISE = /^\W*REVISE\b/;
const NO_FACTS = /^\W*NO FACTS\W*$/;
const NUMBERED = /^\W*\d+[.)]\W*\s\S/m;
const BRACKET = /\s*\[([^\]]+)\]/g;
const SOURCES = /((?:\[[^\]]+\][\s,]*)+)[.*_\s]*$/;

function sourcesOf(fact: string): string[] {
  const brackets = SOURCES.exec(fact)?.[1] ?? "";
  return [...brackets.matchAll(BRACKET)].flatMap(([, names]) => paths(names));
}

function paths(names: string): string[] {
  return names.split(",").map((name) => name.trim().replace(/^\//, ""));
}

// The draft as a customer reads it, with its sources apart.
function withoutSources(draft: string, sections: Map<string, string>) {
  const cited = new Set<string>();
  const reply = draft.replace(BRACKET, (bracket, names: string) => {
    const found = paths(names);
    if (!found.every((path) => sections.has(path))) return bracket;
    found.forEach((path) => cited.add(path));
    return "";
  });
  const sources = [...cited].map((path) => ({
    title: sections.get(path) ?? path,
    location: path,
  }));
  return { reply: reply.trim(), sources };
}

function researchProblem(text: string, sections: Map<string, string>) {
  if (NO_FACTS.test(text)) return undefined;
  // Headings and lead-ins such as "Refund limits:" state no fact.
  const facts = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /\w/.test(line) && !/^#|:\W*$/.test(line));
  if (facts.length === 0) {
    return "it has no facts. It must list facts with their sources, or answer NO FACTS";
  }
  for (const fact of facts) {
    const sources = sourcesOf(fact);
    if (sources.length === 0) {
      return `this line doesn't end with its source in brackets: "${fact}"`;
    }
    const unknown = sources.find((source) => !sections.has(source));
    if (unknown !== undefined) {
      return `it cites [${unknown}], which is not the path#heading of a section that it read in this run: "${fact}"`;
    }
  }
  return undefined;
}

// Copies may be quoted or wrapped differently.
function plain(text: string): string {
  return text.replace(/^\s*>/gm, "").replace(/\s+/g, " ").trim();
}

// The orchestrator passes the texts on, so it could send the editor others.
function inputProblem(prompt: string, { facts, draft }: Run) {
  if (facts === undefined) {
    return "the researcher has no accepted result yet, so run the researcher and the writer first";
  }
  if (draft === undefined)
    return "there is no draft yet, so run the writer first";
  const sent = plain(prompt);
  if (!sent.includes(plain(draft))) {
    return "its input didn't have the writer's latest draft, word for word";
  }
  if (!sent.includes(plain(facts))) {
    return "its input didn't have the researcher's latest result, word for word";
  }
  return undefined;
}

function reviewProblem(text: string) {
  if (APPROVED.test(text)) return undefined;
  if (!REVISE.test(text)) {
    return "it must be APPROVED alone, or REVISE with numbered edits";
  }
  if (!NUMBERED.test(text)) return "REVISE came without numbered edits";
  return undefined;
}

function problemWith(agent: string, prompt: string, text: string, run: Run) {
  if (!text) return "it is empty";
  if (agent === "researcher") return researchProblem(text, run.sections);
  if (agent === "editor") {
    return inputProblem(prompt, run) ?? reviewProblem(text);
  }
  return undefined;
}

// New facts or a new draft need their own review, so they drop the last one.
function keep(agent: string, text: string | undefined, run: Run) {
  run.review = agent === "editor" ? text : undefined;
  if (agent === "researcher") run.facts = text;
  if (agent === "writer" && text !== undefined) run.draft = text;
}

function agentCalled(input: unknown): string {
  const { subagent_type } = (input ?? {}) as { subagent_type?: unknown };
  return typeof subagent_type === "string" ? subagent_type : "unknown";
}

function promptOf(input: unknown): string {
  return String((input as { prompt?: unknown } | null)?.prompt ?? "");
}

// An agent that didn't finish, such as one in the background, has no text.
function agentText(response: unknown): string {
  const { status, content } = (response ?? {}) as {
    status?: unknown;
    content?: unknown;
  };
  if (status !== "completed" || !Array.isArray(content)) return "";
  return content
    .flatMap((part) => (part?.type === "text" ? [String(part.text)] : []))
    .join("\n")
    .trim();
}

function allowed(agent: string, tool: string, input: unknown): boolean {
  if (agent === "researcher") return KNOWLEDGE_TOOL_NAMES.includes(tool);
  if (agent !== ORCHESTRATOR_NAME || tool !== AGENT_TOOL) return false;
  return agentCalled(input) in agents();
}

// The SDK also offers its own agents, and the researcher's tools to every agent.
export function permit(run: Run): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== "PreToolUse") return {};
    const agent = input.agent_type ?? ORCHESTRATOR_NAME;
    if (allowed(agent, input.tool_name, input.tool_input)) return {};
    const target = toolName(input.tool_name);
    const reason =
      "Not allowed: the orchestrator only runs the researcher, writer and editor, and only the researcher reads documents";
    run.add({ agent, kind: "refused", target, detail: reason });
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    };
  };
}

// Without this, the orchestrator could get a task id instead of the agent's result.
export const foreground: HookCallback = async (input) => {
  if (input.hook_event_name !== "PreToolUse") return {};
  if (input.tool_name !== AGENT_TOOL) return {};
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      updatedInput: {
        ...(input.tool_input as Record<string, unknown>),
        run_in_background: false,
      },
    },
  };
};

// Refuses a bad result and keeps a good one, which decides the reply.
export function guardrail(run: Run): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== "PostToolUse") return {};
    if (input.tool_name !== AGENT_TOOL) return {};
    const agent = agentCalled(input.tool_input);
    const text = agentText(input.tool_response);
    const problem = problemWith(agent, promptOf(input.tool_input), text, run);
    keep(agent, problem ? undefined : text, run);
    if (!problem) return {};
    run.add({ agent, kind: "refused", target: agent, detail: problem });
    return {
      decision: "block",
      reason: `The ${agent}'s result was refused: ${problem}. Run the ${agent} again with this reason.`,
    };
  };
}

function toolName(name: string): string {
  return name.replace(`mcp__${KNOWLEDGE_SERVER}__`, "");
}

export function record(run: Run): HookCallback {
  return async (input) => {
    if (
      input.hook_event_name !== "PreToolUse" &&
      input.hook_event_name !== "PostToolUse"
    ) {
      return {};
    }
    const agent = input.agent_type ?? ORCHESTRATOR_NAME;
    const isResult = input.hook_event_name === "PostToolUse";
    if (input.tool_name === AGENT_TOOL) {
      const other = agentCalled(input.tool_input);
      const [from, to] = isResult ? [other, agent] : [agent, other];
      run.add({ agent: from, kind: "handoff", target: to });
      return {};
    }
    const target = toolName(input.tool_name);
    if (isResult) {
      run.add({ agent, kind: "result", target });
      return {};
    }
    const detail = JSON.stringify(input.tool_input);
    run.add({ agent, kind: "call", target, detail });
    return {};
  };
}

function knowledgeServer(run: Run) {
  const sawSection: ToolContext["sawSection"] = ({ path, title }) =>
    run.sections.set(path, title);
  return createSdkMcpServer({
    name: KNOWLEDGE_SERVER,
    tools: KNOWLEDGE_TOOLS.map(({ name, description, input }) =>
      sdkTool(
        name,
        description,
        input.shape,
        async (args) => {
          const result = await runTool(KNOWLEDGE_TOOLS, name, args, {
            sawSection,
          });
          const text = result.ok ? result.output : result.error;
          return { content: [{ type: "text", text }], isError: !result.ok };
        },
        { alwaysLoad: true },
      ),
    ),
  });
}

function optionsFor(run: Run, model?: string): Options {
  return {
    systemPrompt: ORCHESTRATOR,
    model: model ?? LARGE,
    agents: agents(model),
    mcpServers: { [KNOWLEDGE_SERVER]: knowledgeServer(run) },
    hooks: {
      PreToolUse: [
        { hooks: [record(run)] },
        { hooks: [permit(run)], onFailure: "block" },
        { matcher: AGENT_TOOL, hooks: [foreground], onFailure: "block" },
      ],
      PostToolUse: [
        { hooks: [record(run)] },
        { matcher: AGENT_TOOL, hooks: [guardrail(run)] },
      ],
    },
    maxTurns: MAX_TURNS,
    // Anything else is denied without asking.
    tools: [AGENT_TOOL],
    allowedTools: [AGENT_TOOL, ...KNOWLEDGE_TOOL_NAMES],
    permissionMode: "dontAsk",
    // As claudeCli: the machine's sign-in, with no settings, saved session or API key.
    env: getClaudeCliEnv(),
    cwd: tmpdir(),
    settingSources: [],
    strictMcpConfig: true,
    persistSession: false,
    // The question is data: no @file mentions or slash commands.
    verbatimPrompts: true,
  };
}

export type Explanation = {
  approved: boolean;
  // The approved reply; or why the run stopped, the last draft and the edits it still needs.
  reply: string;
  // The sections that an approved reply is based on.
  sources: { title: string; location: string }[];
  trace: Step[];
  // Dollars at API prices, as the SDK estimates them.
  cost: number;
  // The orchestrator's turns.
  turns: number;
};

export type ExplainEvents = {
  trace(step: Step): void;
  // The reply, once the run ends. One that isn't approved says so first.
  text(text: string): void;
};

export type RunQuery = (params: {
  prompt: string;
  options: Options;
}) => AsyncIterable<SDKMessage>;

function failureOf(result: SDKResultMessage | undefined, thrown?: string) {
  if (result?.subtype === "error_max_turns") {
    return `The run stopped at its limit of ${MAX_TURNS} turns.`;
  }
  if (result?.subtype === "success") {
    return result.is_error ? `The run failed: ${result.result}` : undefined;
  }
  const reason = result?.errors.join("; ") || thrown;
  return `The run failed: ${reason ?? "it ended without a result"}`;
}

// What the last draft still needs before someone can send it.
function remaining(run: Run): string {
  if (run.approved)
    return "The editor approved this draft before the run stopped.";
  if (run.review === undefined) return "The editor didn't approve this draft.";
  return `Remaining edits:\n${run.review.replace(/^\W*REVISE\W*/, "").trim()}`;
}

function unapproved(run: Run, failure?: string): string {
  if (run.draft === undefined) {
    return failure ?? "The agents ended without a draft.";
  }
  const parts = [run.draft, remaining(run)];
  return (failure ? [failure, ...parts] : parts).join("\n\n");
}

// Never throws once the run starts: a failed run is a reply that isn't approved.
export async function explain(
  question: string,
  on: ExplainEvents,
  run: RunQuery = query,
  model?: string,
): Promise<Explanation> {
  const state = new Run(on.trace);
  let result: SDKResultMessage | undefined;
  let thrown: string | undefined;
  try {
    const messages = run({
      prompt: question,
      options: optionsFor(state, model),
    });
    for await (const message of messages) {
      if (message.type === "result") result = message;
    }
  } catch (error) {
    thrown = (error as Error).message;
  }
  const failure = failureOf(result, thrown);
  const approved = failure === undefined && state.approved;
  const { reply, sources } =
    approved && state.draft
      ? withoutSources(state.draft, state.sections)
      : { reply: unapproved(state, failure), sources: [] };
  on.text(approved ? reply : `NOT APPROVED\n\n${reply}`);
  return {
    approved,
    reply,
    sources,
    trace: state.trace,
    cost: result?.total_cost_usd ?? 0,
    turns: result?.num_turns ?? 0,
  };
}
