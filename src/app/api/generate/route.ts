import {
  type ErrorResponse,
  GenerateRequestSchema,
} from "@/app/api/generate/types";
import { chatModel, ChatUnavailableError } from "@/lib/chat";
import { streamPage } from "@/lib/generate";
import { requestSummary } from "@/lib/requests";
import { withTrace } from "@/lib/tracing";
import { toRequestValidationIssues } from "@/lib/validation";
import { NO_VISITOR, visitorId } from "@/lib/visitor";

// Seconds a page may take.
export const maxDuration = 60;

// TODO(auth): require an authenticated caller.

export async function POST(request: Request) {
  const visitor = await visitorId();
  if (!visitor) {
    return Response.json({ error: NO_VISITOR } satisfies ErrorResponse, {
      status: 400,
    });
  }
  return withTrace({ tenant: visitor, name: "generate" }, () =>
    generate(request),
  );
}

async function generate(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Request body must be valid JSON" } satisfies ErrorResponse,
      { status: 400 },
    );
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json(
      { error: "Request body must be a JSON object" } satisfies ErrorResponse,
      { status: 400 },
    );
  }

  const result = GenerateRequestSchema.safeParse(body);
  if (!result.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: toRequestValidationIssues(result.error),
      } satisfies ErrorResponse,
      { status: 422 },
    );
  }

  try {
    const page = await streamPage({
      model: chatModel("large"),
      summary: await requestSummary(),
      ...result.data,
      abortSignal: request.signal,
    });
    return new Response(page, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (!(error instanceof ChatUnavailableError)) throw error;
    console.error(`Page generation is unavailable: ${error.message}`);
    return Response.json(
      {
        error: "Page generation is not available right now",
      } satisfies ErrorResponse,
      { status: 503 },
    );
  }
}
