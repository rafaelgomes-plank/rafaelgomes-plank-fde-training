import { createUIMessageStreamResponse, type LanguageModel } from "ai";
import { after } from "next/server";

import { ChatRequestSchema, type ErrorResponse } from "@/app/api/chat/types";
import {
  chatModel,
  chatTools,
  ChatUnavailableError,
  parseMessages,
  streamChat,
} from "@/lib/chat";
import { messageText } from "@/lib/chat-message";
import { compact, SummaryError, summaryNote } from "@/lib/context";
import { learn, memoryNote, recall } from "@/lib/memory";
import {
  type RequestValidationIssue,
  toRequestValidationIssues,
} from "@/lib/validation";
import { visitorId } from "@/lib/visitor";

// Seconds a reply may take, tool calls included.
export const maxDuration = 60;

// TODO(auth): require an authenticated caller.

function unavailable() {
  return Response.json(
    { error: "Chat is not available right now" } satisfies ErrorResponse,
    { status: 503 },
  );
}

function badRequest(issues: RequestValidationIssue[]) {
  return Response.json(
    { error: "Invalid request", issues } satisfies ErrorResponse,
    { status: 400 },
  );
}

export async function POST(request: Request) {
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

  let model: LanguageModel;
  try {
    model = chatModel("large");
  } catch (error) {
    if (!(error instanceof ChatUnavailableError)) throw error;
    console.error(`Chat is unavailable: ${error.message}`);
    return unavailable();
  }

  const visitor = await visitorId();
  const [{ memories, unavailable: memoryUnavailable }, compacted] =
    await Promise.all([
      recall(visitor),
      compact(chatModel("small"), parsed.messages).catch((error: unknown) => {
        if (error instanceof SummaryError) return error;
        throw error;
      }),
    ]);
  if (compacted instanceof SummaryError) {
    console.error(compacted, compacted.cause);
    return unavailable();
  }
  const { messages, summary } = compacted;
  const question = parsed.messages.findLast(({ role }) => role === "user");

  function onFinished(assistant: string) {
    // Without the known facts, extraction can't tell what is new.
    if (!visitor || !question || memoryUnavailable) return;
    const exchange = { user: messageText(question), assistant };
    after(() => learn(visitor, exchange, memories));
  }

  return createUIMessageStreamResponse({
    stream: await streamChat({
      model,
      messages,
      tools,
      note: [memoryNote(memories), summary && summaryNote(summary)]
        .filter(Boolean)
        .join("\n"),
      memoryUnavailable,
      onFinished,
      abortSignal: request.signal,
    }),
  });
}
