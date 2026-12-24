import {
  type ErrorResponse,
  GenerateRequestSchema,
} from "@/app/api/generate/types";
import { streamPage } from "@/lib/generate";
import { ChatUnavailableError } from "@/lib/models";
import { allow } from "@/lib/rate-limit";
import { requestSummary } from "@/lib/requests";
import { taskModel } from "@/lib/routing";
import { withTrace } from "@/lib/tracing";
import { toRequestValidationIssues } from "@/lib/validation";
import { NO_VISITOR, visitorId } from "@/lib/visitor";

// Seconds a page may take.
export const maxDuration = 60;

// Pages one visitor may ask for in any 5 minutes.
const RATE = { limit: 20, per: 5 * 60_000 };
const TOO_MANY_PAGES =
  "You've asked for too many pages. Try again in a few minutes.";

// TODO(auth): require an authenticated caller.

export async function POST(request: Request) {
  const visitor = await visitorId();
  if (!visitor) {
    return Response.json({ error: NO_VISITOR } satisfies ErrorResponse, {
      status: 400,
    });
  }
  return withTrace({ tenant: visitor, name: "generate" }, () =>
    generate(request, visitor),
  );
}

async function generate(request: Request, visitor: string) {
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

  if (!(await allow(`generate:${visitor}`, RATE))) {
    return Response.json({ error: TOO_MANY_PAGES } satisfies ErrorResponse, {
      status: 429,
    });
  }

  try {
    const page = await streamPage({
      model: taskModel("generate"),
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
