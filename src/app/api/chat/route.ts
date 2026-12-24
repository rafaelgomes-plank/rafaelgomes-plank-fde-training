import { createUIMessageStreamResponse } from "ai";
import { after } from "next/server";

import {
  ChatRequestSchema,
  type ErrorResponse,
  NewestTextSchema,
} from "@/app/api/chat/types";
import {
  chatTools,
  ChatUnavailableError,
  parseMessages,
  streamChat,
} from "@/lib/chat";
import { messageText, TOO_MANY_MESSAGES } from "@/lib/chat-message";
import { compact, contextNote } from "@/lib/context";
import { learn, memoryNote, recall } from "@/lib/memory";
import type { Model } from "@/lib/models";
import { CHAT_PROMPT, livePrompt } from "@/lib/prompts";
import { allow } from "@/lib/rate-limit";
import { taskModel } from "@/lib/routing";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";
import {
  type RequestValidationIssue,
  toRequestValidationIssues,
} from "@/lib/validation";
import { type TraceContext, withTrace } from "@/lib/tracing";
import { NO_VISITOR, visitorId } from "@/lib/visitor";

// Seconds a reply may take, tool calls included.
export const maxDuration = 60;

// Messages one visitor may send in any 5 minutes.
const RATE = { limit: 20, per: 5 * 60_000 };

// TODO(auth): require an authenticated caller.

function badRequest(issues: RequestValidationIssue[]) {
  return Response.json(
    { error: "Invalid request", issues } satisfies ErrorResponse,
    { status: 400 },
  );
}

export async function POST(request: Request) {
  const visitor = await visitorId();
  if (!visitor) {
    return Response.json({ error: NO_VISITOR } satisfies ErrorResponse, {
      status: 400,
    });
  }
  const trace = { tenant: visitor, name: "chat" };
  return withTrace(trace, () => reply(request, visitor, trace));
}

async function reply(request: Request, visitor: string, trace: TraceContext) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Request body must be valid JSON" } satisfies ErrorResponse,
      { status: 400 },
    );
  }

  const envelope = ChatRequestSchema.safeParse(body);
  if (!envelope.success) {
    return badRequest(toRequestValidationIssues(envelope.error));
  }
  const tools = chatTools();
  const parsed = await parseMessages(envelope.data.messages, tools);
  if (!parsed.ok) return badRequest(parsed.issues);
  const newest = NewestTextSchema.safeParse({
    messages: messageText(parsed.messages.at(-1)!),
  });
  if (!newest.success) {
    return badRequest(toRequestValidationIssues(newest.error));
  }

  let model: Model;
  let summarizer: Model;
  try {
    model = taskModel("chat");
    summarizer = taskModel("summarize");
  } catch (error) {
    if (!(error instanceof ChatUnavailableError)) throw error;
    console.error(`Chat is unavailable: ${error.message}`);
    return Response.json(
      { error: "Chat is not available right now" } satisfies ErrorResponse,
      { status: 503 },
    );
  }

  if (!(await allow(`chat:${visitor}`, RATE))) {
    return Response.json({ error: TOO_MANY_MESSAGES } satisfies ErrorResponse, {
      status: 429,
    });
  }

  const conversation = { visitor, chat: envelope.data.id };
  const [chosen, { memories, unavailable }, compacted] = await Promise.all([
    livePrompt(CHAT_PROMPT, visitor, CUSTOMER_PROMPT),
    recall(visitor),
    compact(summarizer, parsed.messages, {
      conversation,
      abortSignal: request.signal,
    }),
  ]);
  const question = parsed.messages.findLast(({ role }) => role === "user");

  function onFinished(assistant: string) {
    // Without the known facts, extraction can't tell what is new.
    if (!question || unavailable) return;
    const exchange = { user: messageText(question), assistant };
    after(() => withTrace(trace, () => learn(visitor, exchange, memories)));
  }

  // Only the reply's calls carry the version; summaries and memory don't.
  const replyTrace = { ...trace, prompt: chosen.label };
  const stream = await withTrace(replyTrace, () =>
    streamChat({
      model,
      messages: compacted.messages,
      tools,
      prompt: chosen.text,
      note: [memoryNote(memories), contextNote(compacted)]
        .filter(Boolean)
        .join("\n"),
      memoryUnavailable: unavailable,
      onFinished,
      abortSignal: request.signal,
    }),
  );
  return createUIMessageStreamResponse({ stream });
}
