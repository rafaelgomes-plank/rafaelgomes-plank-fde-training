import {
  type ErrorResponse,
  IntakeBodySchema,
  type IntakeResponse,
} from "@/app/api/intake/types";
import { track } from "@/lib/analytics";
import { chatModel, ChatUnavailableError } from "@/lib/chat";
import { intake, InvalidTriageError } from "@/lib/intake";
import {
  REQUEST_STORE_FULL_MESSAGE,
  RequestStoreFullError,
} from "@/lib/request-errors";
import { toRequestValidationIssues } from "@/lib/validation";

// Seconds an intake may take, the model call included.
export const maxDuration = 60;

// TODO(auth): require an authenticated caller.

function toErrorResponse(error: unknown): Response {
  if (error instanceof InvalidTriageError) {
    console.error(`Intake got an invalid triage: ${error.message}`);
    return Response.json(
      {
        error: "The message couldn't be turned into a request. Try again.",
      } satisfies ErrorResponse,
      { status: 502 },
    );
  }
  if (error instanceof ChatUnavailableError) {
    console.error(`Intake is unavailable: ${error.message}`);
    return Response.json(
      { error: "Intake is not available right now" } satisfies ErrorResponse,
      { status: 503 },
    );
  }
  if (error instanceof RequestStoreFullError) {
    return Response.json(
      { error: REQUEST_STORE_FULL_MESSAGE } satisfies ErrorResponse,
      { status: 503 },
    );
  }
  throw error;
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

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json(
      { error: "Request body must be a JSON object" } satisfies ErrorResponse,
      { status: 400 },
    );
  }

  const result = IntakeBodySchema.safeParse(body);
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
    const created = await intake(result.data.message, chatModel("small"));
    await track("request_submitted", {
      requestId: created.id,
      team: created.team,
      priority: created.priority,
      channel: "api",
    });
    return Response.json(created satisfies IntakeResponse, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
