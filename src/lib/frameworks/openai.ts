import "server-only";

import {
  Agent,
  type ModelProvider,
  OpenAIProvider,
  Runner,
  tool as sdkTool,
} from "@openai/agents";

import { getEnv } from "@/lib/env";
import {
  INSTRUCTIONS,
  maxSteps,
  type ResearcherResult,
  researcherResult,
} from "@/lib/frameworks/researcher";
import { newNotebook, researchTools } from "@/lib/frameworks/tools";
import { addUsage, runTool, strictSchema, type Usage } from "@/lib/providers";

const MODEL = "gpt-6-luna";

const SUBJECT =
  /\b(?:order|shipping|refund|invoice|vendor|deliver(?:y|ies)|return|exchange|warrant(?:y|ies)|damage|cancellation|payment|supplier|stock|expense|travel|equipment|complaint|ticket|customer)s?\b/i;

type StrictSchema = {
  type: "object";
  properties: Record<string, object>;
  required: string[];
  additionalProperties: false;
};

export async function runOpenAI(
  question: string,
  {
    web,
    modelProvider = new OpenAIProvider({ apiKey: getEnv().OPENAI_API_KEY }),
  }: { web?: boolean; modelProvider?: ModelProvider } = {},
): Promise<ResearcherResult> {
  const started = performance.now();
  const notebook = newNotebook(question);
  const tools = researchTools(notebook, { web });
  let toolCalls = 0;
  let reachedLimit = false;

  const agentTools = tools.map(({ name, description, inputSchema }) =>
    sdkTool({
      name,
      description,
      parameters: strictSchema(inputSchema) as StrictSchema,
      execute: async (input) => {
        toolCalls += 1;
        const result = await runTool(tools, name, input);
        return result.ok ? result.output : `Error: ${result.error}`;
      },
    }),
  );
  const isReport = ({ name }: { name: string }) => name === "write_report";

  const writer = new Agent({
    name: "Writer",
    model: MODEL,
    instructions: `${INSTRUCTIONS}\n\nYou are the Writer. The research is done, so do only step 4.`,
    tools: agentTools.filter(isReport),
    modelSettings: { toolChoice: "write_report" },
    resetToolChoice: false,
    // A refused report goes back to the Writer.
    toolUseBehavior: () =>
      notebook.report === undefined
        ? { isFinalOutput: false, isInterrupted: undefined }
        : {
            isFinalOutput: true,
            isInterrupted: undefined,
            finalOutput: notebook.report,
          },
  });
  const researcher = new Agent({
    name: "Researcher",
    model: MODEL,
    instructions: `${INSTRUCTIONS}\n\nYou are the Researcher. Do steps 1 to 3, then hand off to the Writer, who does step 4.`,
    tools: agentTools.filter((tool) => !isReport(tool)),
    // Empty, because the SDK would set a low verbosity.
    modelSettings: {},
    handoffs: [writer],
    inputGuardrails: [
      {
        name: "Research desk subjects",
        // Finishes before the first model call.
        runInParallel: false,
        execute: async () => ({
          tripwireTriggered: !SUBJECT.test(question),
          outputInfo: undefined,
        }),
      },
    ],
  });

  const runner = new Runner({
    modelProvider,
    // The SDK would upload each run's content to OpenAI.
    tracingDisabled: true,
    // Nothing is stored, so each turn sends the reasoning back itself.
    modelSettings: {
      store: false,
      providerData: { include: ["reasoning.encrypted_content"] },
    },
  });
  const { rawResponses } = await runner.run(researcher, question, {
    maxTurns: maxSteps,
    toolNotFoundBehavior: "return_error_to_model",
    errorHandlers: {
      maxTurns: () => {
        reachedLimit = true;
        return { finalOutput: "" };
      },
    },
  });
  const usage: Usage = { input_tokens: 0, output_tokens: 0 };
  for (const { usage: call } of rawResponses) {
    const [details] = call.inputTokensDetails;
    addUsage(usage, {
      input_tokens: call.inputTokens,
      output_tokens: call.outputTokens,
      cache_read_tokens: Number(details?.cached_tokens ?? 0),
      cache_write_tokens: Number(details?.cache_write_tokens ?? 0),
    });
  }
  return researcherResult({
    notebook,
    model: MODEL,
    usage,
    toolCalls,
    ms: performance.now() - started,
    reachedLimit,
  });
}
