import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import {
  convertToModelMessages,
  type FinishReason,
  isStepCount,
  type LanguageModel,
  safeValidateUIMessages,
  streamText,
  tool,
  type ToolSet,
  toUIMessageStream,
  TypeValidationError,
} from "ai";
import { z } from "zod";

import {
  type ChatMessage,
  ChatMetadataSchema,
  messageText,
} from "@/lib/chat-message";
import { cliModel } from "@/lib/cli-model";
import { getConfig } from "@/lib/config";
import { getEnv } from "@/lib/env";
import {
  anthropic,
  claudeCli,
  DEFAULT_MAX_TOKENS,
  MAX_ROUNDS,
  openai,
  type Provider,
  runTool,
} from "@/lib/providers";
import { SYSTEM_PROMPT } from "@/lib/system-prompt";
import { getTools, type Tool } from "@/lib/tools";
import {
  type RequestValidationIssue,
  toRequestValidationIssues,
} from "@/lib/validation";

export class ChatUnavailableError extends Error {}

// The local command answers on the developer's Claude login, so deploys can't use it.
function localCliModel(id: string): LanguageModel {
  if (getConfig().environment !== "development") {
    throw new ChatUnavailableError(
      "claude-cli only runs locally: set CHAT_PROVIDER to anthropic or openai",
    );
  }
  return cliModel(id);
}

function requireKey(name: "ANTHROPIC_API_KEY" | "OPENAI_API_KEY"): string {
  const key = getEnv()[name];
  if (!key) throw new ChatUnavailableError(`${name} is not set`);
  return key;
}

// The first one is the default.
const BACKENDS: {
  provider: Provider;
  model(id: string): LanguageModel;
}[] = [
  { provider: claudeCli(), model: localCliModel },
  {
    provider: anthropic(),
    model: (id) =>
      createAnthropic({ apiKey: requireKey("ANTHROPIC_API_KEY") })(id),
  },
  {
    provider: openai(),
    model: (id) => createOpenAI({ apiKey: requireKey("OPENAI_API_KEY") })(id),
  },
];

export type ModelSize = "small" | "large";

// Where each provider lists its model of that size.
const MODEL_INDEX: Record<ModelSize, number> = { small: 0, large: 1 };

export function chatModel(size: ModelSize = "small"): LanguageModel {
  const name = getEnv().CHAT_PROVIDER || BACKENDS[0].provider.name;
  const backend = BACKENDS.find(({ provider }) => provider.name === name);
  if (!backend) {
    throw new ChatUnavailableError(`CHAT_PROVIDER "${name}" is not known`);
  }
  return backend.model(backend.provider.models[MODEL_INDEX[size]].id);
}

const ToolResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), output: z.string() }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

function chatTool(definition: Tool) {
  return tool({
    description: definition.description,
    inputSchema: definition.input,
    outputSchema: ToolResultSchema,
    execute: (input) => runTool([definition], definition.name, input),
    // The model reads the same text as in the terminal's loop.
    toModelOutput: ({ output }) =>
      output.ok
        ? { type: "text", value: output.output }
        : { type: "error-text", value: output.error },
  });
}

export function chatTools(): ToolSet {
  return Object.fromEntries(
    getTools().map((definition) => [definition.name, chatTool(definition)]),
  );
}

export type ParsedMessages =
  | { ok: true; messages: ChatMessage[] }
  | { ok: false; issues: RequestValidationIssue[] };

export async function parseMessages(
  messages: unknown[],
  tools: ToolSet,
): Promise<ParsedMessages> {
  const result = await safeValidateUIMessages<ChatMessage>({
    messages,
    metadataSchema: ChatMetadataSchema,
    tools,
  });
  if (!result.success) {
    return { ok: false, issues: messageIssues(result.error) };
  }
  const issues = result.data.flatMap(unsupported);
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, messages: result.data };
}

// Names the field without echoing its value, which the SDK's message includes.
function messageIssues(error: Error): RequestValidationIssue[] {
  if (!TypeValidationError.isInstance(error)) {
    return [{ path: "messages", message: "Invalid messages" }];
  }
  // `messages[0].parts` and `messages.0.parts` name the same field.
  const field = (error.context?.field ?? "messages").replace(
    /\[(\d+)\]/g,
    ".$1",
  );
  if (error.cause instanceof z.core.$ZodError) {
    return toRequestValidationIssues(error.cause).map(({ path, message }) => ({
      path: path ? `${field}.${path}` : field,
      message,
    }));
  }
  const message = typeof error.cause === "string" ? error.cause : "Invalid";
  return [{ path: field, message }];
}

// Valid for the SDK, but streamText rejects system messages and may fetch file URLs.
function unsupported(
  message: ChatMessage,
  index: number,
): RequestValidationIssue[] {
  if (message.role === "system") {
    return [
      {
        path: `messages.${index}.role`,
        message: "System messages are not allowed",
      },
    ];
  }
  return message.parts.flatMap((part, i) =>
    part.type === "file" || part.type === "reasoning-file"
      ? [
          {
            path: `messages.${index}.parts.${i}`,
            message: "Files are not supported",
          },
        ]
      : [],
  );
}

// Ending on tool calls means the step limit stopped the loop.
function isCutShort(reason: FinishReason): boolean {
  return reason === "length" || reason === "tool-calls";
}

type ChatTurn = {
  model: LanguageModel;
  messages: ChatMessage[];
  tools: ToolSet;
  // Added to the system prompt.
  note?: string;
  memoryUnavailable?: boolean;
  // Gets the reply's text once it ends normally: never for a reply that
  // failed, was stopped or was cut short.
  onFinished?(text: string): void;
  abortSignal?: AbortSignal;
};

export async function streamChat({
  model,
  messages,
  tools,
  note,
  memoryUnavailable,
  onFinished,
  abortSignal,
}: ChatTurn) {
  const result = streamText({
    model,
    instructions: note ? `${SYSTEM_PROMPT}\n${note}` : SYSTEM_PROMPT,
    // A tool call that Stop cut off has no result to send back.
    messages: await convertToModelMessages(messages, {
      tools,
      ignoreIncompleteToolCalls: true,
    }),
    tools,
    stopWhen: isStepCount(MAX_ROUNDS),
    maxOutputTokens: DEFAULT_MAX_TOKENS,
    abortSignal,
  });
  return toUIMessageStream<ToolSet, ChatMessage>({
    stream: result.stream,
    tools,
    messageMetadata: ({ part }) => {
      if (part.type === "start" && memoryUnavailable) {
        return { memoryUnavailable };
      }
      if (part.type === "finish" && isCutShort(part.finishReason)) {
        return { cutShort: true };
      }
    },
    onEnd: ({ responseMessage, finishReason, isAborted, isCancelled }) => {
      if (isAborted || isCancelled || finishReason !== "stop") return;
      onFinished?.(messageText(responseMessage));
    },
  });
}
