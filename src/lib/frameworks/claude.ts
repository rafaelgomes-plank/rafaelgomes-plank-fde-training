import "server-only";

import { tmpdir } from "node:os";

import {
  createSdkMcpServer,
  type HookCallback,
  type Options,
  query,
  type SDKMessage,
  type SDKResultMessage,
  tool as sdkTool,
} from "@anthropic-ai/claude-agent-sdk";

import { getClaudeCliEnv } from "@/lib/env";
import {
  INSTRUCTIONS,
  maxSteps,
  type ResearcherResult,
  researcherResult,
} from "@/lib/frameworks/researcher";
import { newNotebook, researchTools } from "@/lib/frameworks/tools";
import { printable } from "@/lib/printable";
import { addUsage, runTool, type Usage } from "@/lib/providers";
import type { Tool } from "@/lib/tool";

const MODEL = "claude-haiku-5-5";
const SERVER = "research";
// The SDK runs only read-only tools side by side.
const READ_ONLY = ["web_search", "read_url"];

type RunQuery = (params: {
  prompt: string;
  options: Options;
}) => AsyncIterable<SDKMessage>;

function researchServer(tools: Tool[]) {
  return createSdkMcpServer({
    name: SERVER,
    tools: tools.map(({ name, description, input }) =>
      sdkTool(
        name,
        description,
        input.shape,
        async (args) => {
          const result = await runTool(tools, name, args);
          const text = result.ok ? result.output : result.error;
          return { content: [{ type: "text", text }], isError: !result.ok };
        },
        {
          alwaysLoad: true,
          annotations: { readOnlyHint: READ_ONLY.includes(name) },
        },
      ),
    ),
  });
}

// The SDK's assistant messages hold placeholder counts, unlike the stream.
function countUsage(total: Usage, message: SDKMessage) {
  if (message.type !== "stream_event") return;
  if (message.event.type !== "message_delta") return;
  const { usage } = message.event;
  const read = usage.cache_read_input_tokens ?? 0;
  const write = usage.cache_creation_input_tokens ?? 0;
  addUsage(total, {
    input_tokens: (usage.input_tokens ?? 0) + read + write,
    output_tokens: usage.output_tokens,
    cache_read_tokens: read,
    cache_write_tokens: write,
  });
}

export async function runClaude(
  question: string,
  { web, run = query }: { web?: boolean; run?: RunQuery } = {},
): Promise<ResearcherResult> {
  const started = performance.now();
  const notebook = newNotebook(question);
  const tools = researchTools(notebook, { web });
  const usage: Usage = { input_tokens: 0, output_tokens: 0 };
  let toolCalls = 0;
  let result: SDKResultMessage | undefined;

  const logCall: HookCallback = async (input) => {
    if (input.hook_event_name !== "PreToolUse") return {};
    toolCalls += 1;
    const name = input.tool_name.replace(`mcp__${SERVER}__`, "");
    const args = JSON.stringify(input.tool_input);
    console.error(printable(`claude: ${name} ${args}`));
    return {};
  };

  const messages = run({
    prompt: question,
    options: {
      systemPrompt: INSTRUCTIONS,
      model: MODEL,
      mcpServers: { [SERVER]: researchServer(tools) },
      hooks: { PreToolUse: [{ hooks: [logCall] }] },
      maxTurns: maxSteps,
      tools: [],
      allowedTools: tools.map(({ name }) => `mcp__${SERVER}__${name}`),
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      includePartialMessages: true,
      // The machine's sign-in, with no settings, saved session or API key.
      // costOf prices 5-minute cache writes, not the 1-hour ones a login gets.
      env: { ...getClaudeCliEnv(), CLAUDE_CODE_PROMPT_CACHE_TTL: "5m" },
      cwd: tmpdir(),
      settingSources: [],
      strictMcpConfig: true,
      persistSession: false,
      verbatimPrompts: true,
    },
  });
  try {
    for await (const message of messages) {
      countUsage(usage, message);
      if (message.type === "result") result = message;
    }
  } catch (error) {
    // The SDK also throws after it reports the limit.
    if (result?.subtype !== "error_max_turns") throw error;
  }
  const reachedLimit = result?.subtype === "error_max_turns";
  if (!result || (result.is_error && !reachedLimit)) {
    throw new Error(`The Claude run failed: ${failureOf(result)}`);
  }
  return researcherResult({
    notebook,
    model: MODEL,
    usage,
    toolCalls,
    ms: performance.now() - started,
    reachedLimit,
    sdkDollars: result.total_cost_usd,
  });
}

function failureOf(result?: SDKResultMessage): string {
  if (!result) return "it ended without a result";
  return result.subtype === "success"
    ? result.result
    : result.errors.join("; ");
}
