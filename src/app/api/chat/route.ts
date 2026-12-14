import { createUIMessageStreamResponse, type LanguageModel } from "ai";

import { ChatRequestSchema, type ErrorResponse } from "@/app/api/chat/types";
import {
  chatModel,
  chatTools,
  ChatUnavailableError,
  parseMessages,
  streamChat,
} from "@/lib/chat";
import {
  type RequestValidationIssue,
  toRequestValidationIssues,
} from "@/lib/validation";

// Seconds a reply may take, tool calls included.
export const maxDuration = 60;

// TODO(auth): require an authenticated caller.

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
    model = chatModel();
  } catch (error) {
    if (!(error instanceof ChatUnavailableError)) throw error;
    console.error(`Chat is unavailable: ${error.message}`);
    return Response.json(
      { error: "Chat is not available right now" } satisfies ErrorResponse,
      { status: 503 },
    );
  }

  return createUIMessageStreamResponse({
    stream: await streamChat({
      model,
      messages: parsed.messages,
      tools,
      abortSignal: request.signal,
    }),
  });
}
