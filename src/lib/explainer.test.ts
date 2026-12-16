import type {
  HookCallback,
  HookInput,
  Options,
  SDKMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";

import {
  explain,
  foreground,
  guardrail,
  MAX_TURNS,
  permit,
  Run,
  type RunQuery,
} from "@/lib/explainer";

const LIMITS = "policies/refunds#refund-limits";
const FLIGHTS = "policies/travel#booking-flights-trains-hotels-and-cars";
const FACTS = `- Support agents approve refunds up to 100. [${LIMITS}]`;
const DRAFT = `No, support agents approve refunds up to 100 [${LIMITS}].`;
const REPLY = "No, support agents approve refunds up to 100.";
const REVISE = "REVISE\n1. Name who can approve it.";

const BASE = {
  session_id: "s",
  transcript_path: "",
  cwd: "",
  tool_use_id: "t",
};

function completed(text: string) {
  return { status: "completed", content: [{ type: "text", text }] };
}

function agentCall(agent: string): HookInput {
  return {
    ...BASE,
    hook_event_name: "PreToolUse",
    tool_name: "Agent",
    tool_input: { subagent_type: agent, prompt: "go" },
  };
}

function agentResult(
  agent: string,
  response: unknown,
  prompt = "go",
): HookInput {
  return {
    ...BASE,
    hook_event_name: "PostToolUse",
    tool_name: "Agent",
    tool_input: { subagent_type: agent, prompt },
    tool_response: response,
  };
}

function call(hook: HookCallback, input: HookInput) {
  return hook(input, "t", { signal: new AbortController().signal });
}

describe("foreground", () => {
  it("makes an agent call wait for its result and keeps its input", async () => {
    const input = agentCall("writer");

    expect(await call(foreground, input)).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        updatedInput: {
          subagent_type: "writer",
          prompt: "go",
          run_in_background: false,
        },
      },
    });
  });
});

describe("guardrail", () => {
  function refusal(agent: string, response: unknown) {
    const run = new Run();
    run.sections.set(LIMITS, "Refunds").set(FLIGHTS, "Travel");
    run.facts = FACTS;
    run.draft = DRAFT;
    const prompt = `Facts:\n${FACTS}\n\nDraft:\n> ${DRAFT}`;
    return call(guardrail(run), agentResult(agent, response, prompt));
  }

  it.each([
    ["an unsourced fact", `${FACTS}\n- Leads approve up to 500.`, "source"],
    ["an unsourced sentence", `Agents can't do it.\n${FACTS}`, "source"],
    ["a source it never read", "- Gifts ship free. [faq/gifts#a]", "#a]"],
    ["a document without its heading", "- Yes. [policies/refunds]", "heading"],
    ["no facts at all", "Facts:", "NO FACTS"],
  ])("refuses research with %s", async (_, text, reason) => {
    expect(await refusal("researcher", completed(text))).toEqual({
      decision: "block",
      reason: expect.stringMatching(/Run the researcher again/),
    });
    expect(await refusal("researcher", completed(text))).toHaveProperty(
      "reason",
      expect.stringContaining(reason),
    );
  });

  it.each([
    ["sourced facts", FACTS],
    [
      "a fact with two sources",
      `1. Refunds cover trips. [${LIMITS}, /${FLIGHTS}].`,
    ],
    ["a lead-in before the facts", `Refund limits:\n\n${FACTS}`],
    ["no facts found", "NO FACTS"],
  ])("accepts research with %s", async (_, text) => {
    expect(await refusal("researcher", completed(text))).toEqual({});
  });

  it.each([
    ["REVISE without numbered edits", "REVISE\nMake it friendlier."],
    ["neither answer", "Looks good to me."],
    ["more than APPROVED", "APPROVED, but shorten it."],
  ])("refuses a review with %s", async (_, text) => {
    expect(await refusal("editor", completed(text))).toEqual({
      decision: "block",
      reason: expect.stringMatching(/Run the editor again/),
    });
  });

  it.each(["APPROVED", "**APPROVED**", REVISE])(
    "accepts the review %j",
    async (text) => {
      expect(await refusal("editor", completed(text))).toEqual({});
    },
  );

  it.each([
    ["an older draft", `${FACTS}\nFirst draft`, "latest draft"],
    ["other facts", `- Agents approve all.\n${DRAFT}`, "latest result"],
  ])("refuses a review of %s", async (_, prompt, reason) => {
    const run = new Run();
    run.facts = FACTS;
    run.draft = DRAFT;
    const input = agentResult("editor", completed("APPROVED"), prompt);

    expect(await call(guardrail(run), input)).toEqual({
      decision: "block",
      reason: expect.stringContaining(reason),
    });
    expect(run.approved).toBe(false);
  });

  it("refuses an agent that didn't finish", async () => {
    const started = { status: "async_launched", agentId: "a" };

    expect(await refusal("writer", started)).toHaveProperty(
      "decision",
      "block",
    );
  });
});

describe("permit", () => {
  const denied = {
    hookSpecificOutput: expect.objectContaining({ permissionDecision: "deny" }),
  };
  const search = {
    ...agentCall(""),
    tool_name: "mcp__knowledge__find",
  } as HookInput;

  it("lets the orchestrator run only our agents", async () => {
    const hook = permit(new Run());

    expect(await call(hook, agentCall("editor"))).toEqual({});
    expect(await call(hook, agentCall("general-purpose"))).toEqual(denied);
  });

  it("lets only the researcher use the knowledge tools", async () => {
    const hook = permit(new Run());

    expect(
      await call(hook, { ...search, agent_id: "a", agent_type: "researcher" }),
    ).toEqual({});
    expect(
      await call(hook, { ...search, agent_id: "a", agent_type: "writer" }),
    ).toEqual(denied);
    expect(await call(hook, search)).toEqual(denied);
  });
});

async function fire(options: Options, input: HookInput) {
  for (const { matcher, hooks } of options.hooks?.[input.hook_event_name] ??
    []) {
    if (matcher && "tool_name" in input && matcher !== input.tool_name)
      continue;
    for (const hook of hooks) await call(hook, input);
  }
}

// Calls the real in-process server, as the researcher does.
async function readRefunds(options: Options) {
  const server = options.mcpServers?.knowledge;
  if (!server || !("instance" in server))
    throw new Error("No knowledge server");
  const [near, far] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.instance.connect(far), client.connect(near)]);
  const name = "cat";
  const input = {
    ...BASE,
    agent_id: "a",
    agent_type: "researcher",
    tool_name: `mcp__knowledge__${name}`,
    tool_input: { path: LIMITS },
  };
  await fire(options, { ...input, hook_event_name: "PreToolUse" });
  const result = await client.callTool({ name, arguments: input.tool_input });
  await fire(options, {
    ...input,
    hook_event_name: "PostToolUse",
    tool_response: result.content,
  });
}

function ending(result: object): SDKMessage {
  return {
    type: "result",
    subtype: "success",
    is_error: false,
    result: "done",
    num_turns: 4,
    total_cost_usd: 0.05,
    ...result,
  } as SDKMessage;
}

// Stands in for the SDK: each entry is an agent and what it answers.
function scripted(
  answers: [agent: string, text: string][],
  end: object | Error = {},
): RunQuery {
  return async function* ({ options }) {
    const last: Record<string, string> = {};
    for (const [agent, text] of answers) {
      await fire(options, agentCall(agent));
      if (agent === "researcher") await readRefunds(options);
      const prompt = `${last.researcher}\n\n${last.writer}`;
      await fire(options, agentResult(agent, completed(text), prompt));
      last[agent] = text;
    }
    if (end instanceof Error) throw end;
    yield ending(end);
  };
}

async function explained(run: RunQuery) {
  const steps: string[] = [];
  const texts: string[] = [];
  const result = await explain(
    "Can a support agent approve a $250 refund alone?",
    {
      trace: ({ agent, kind, target }) =>
        steps.push(`${agent} ${kind} ${target}`),
      text: (text) => texts.push(text),
    },
    run,
  );
  return { ...result, steps, text: texts.join("") };
}

describe("explain", () => {
  it("returns the approved draft with its trace, cost and turns", async () => {
    const result = await explained(
      scripted([
        ["researcher", FACTS],
        ["writer", DRAFT],
        ["editor", "APPROVED"],
      ]),
    );

    expect(result).toMatchObject({
      approved: true,
      reply: REPLY,
      sources: [{ title: "Refunds", location: LIMITS }],
      cost: 0.05,
      turns: 4,
      text: REPLY,
    });
    expect(result.steps).toEqual([
      "orchestrator handoff researcher",
      "researcher call cat",
      "researcher result cat",
      "researcher handoff orchestrator",
      "orchestrator handoff writer",
      "writer handoff orchestrator",
      "orchestrator handoff editor",
      "editor handoff orchestrator",
    ]);
    expect(result.trace).toHaveLength(result.steps.length);
    expect(Date.parse(result.trace[0].at)).not.toBeNaN();
  });

  it("returns the last draft and its edits when the editor still wants changes", async () => {
    const result = await explained(
      scripted(
        [
          ["researcher", FACTS],
          ["writer", "First draft"],
          ["editor", REVISE],
          ["writer", "Second draft"],
          ["editor", REVISE],
          ["writer", DRAFT],
          ["editor", "REVISE\n1. Name the lead's limit.\n2. Cite it."],
        ],
        // The orchestrator's own verdict doesn't count.
        { result: "APPROVED" },
      ),
    );

    expect(result).toHaveProperty("approved", false);
    expect(result.text).toBe(
      `NOT APPROVED\n\n${DRAFT}\n\nRemaining edits:\n1. Name the lead's limit.\n2. Cite it.`,
    );
  });

  it("doesn't approve a draft that changed after its review", async () => {
    const { approved } = await explained(
      scripted([
        ["researcher", FACTS],
        ["writer", "First draft"],
        ["editor", "APPROVED"],
        ["writer", DRAFT],
      ]),
    );

    expect(approved).toBe(false);
  });

  it("doesn't approve a draft whose facts changed after its review", async () => {
    const { approved } = await explained(
      scripted([
        ["researcher", FACTS],
        ["writer", DRAFT],
        ["editor", "APPROVED"],
        ["researcher", `- Leads approve refunds up to 500. [${LIMITS}]`],
      ]),
    );

    expect(approved).toBe(false);
  });

  it("doesn't approve a reply written from refused facts", async () => {
    const { approved } = await explained(
      scripted([
        ["researcher", "- Agents approve anything."],
        ["writer", DRAFT],
        ["editor", "APPROVED"],
      ]),
    );

    expect(approved).toBe(false);
  });

  it.each([
    ["an SDK that throws", new Error("no sign-in"), "no sign-in"],
    [
      "an error result",
      { subtype: "error_during_execution", errors: ["overloaded"] },
      "overloaded",
    ],
    ["a failed model call", { is_error: true, result: "API 500" }, "API 500"],
    [
      "the turn limit",
      { subtype: "error_max_turns", errors: [], num_turns: MAX_TURNS },
      "limit of 24 turns",
    ],
  ])("explains a run stopped by %s", async (_, end, reason) => {
    const result = await explained(
      scripted(
        [
          ["researcher", FACTS],
          ["writer", DRAFT],
          ["editor", "APPROVED"],
        ],
        end,
      ),
    );

    expect(result).toHaveProperty("approved", false);
    expect(result.reply).toContain(reason);
    expect(result.reply).toContain(
      `${DRAFT}\n\nThe editor approved this draft before the run stopped.`,
    );
    expect(result.text).toBe(`NOT APPROVED\n\n${result.reply}`);
  });
});
