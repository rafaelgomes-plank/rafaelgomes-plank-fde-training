import {
  type ErrorResponse,
  IntakeBodySchema,
  type IntakeResponse,
} from "@/app/api/intake/types";
import { track } from "@/lib/analytics";
import { intake, InvalidTriageError } from "@/lib/intake";
import { ChatUnavailableError } from "@/lib/models";
import { allow } from "@/lib/rate-limit";
import {
  REQUEST_STORE_FULL_MESSAGE,
  RequestStoreFullError,
} from "@/lib/request-errors";
import type { WorkRequest } from "@/lib/request-model";
import { taskModel } from "@/lib/routing";
import { withTrace } from "@/lib/tracing";
import { toRequestValidationIssues } from "@/lib/validation";

// Seconds an intake may take, the model call included.
export const maxDuration = 60;

// Calls one address may make in any 5 minutes.
const RATE = { limit: 20, per: 5 * 60_000 };
const TOO_MANY_CALLS = "Too many requests. Try again in a few minutes.";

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

// The request is already stored, so a failure here must not fail the call: the
// caller would send it again.
async function trackFiled({ id, team, priority }: WorkRequest) {
  try {
    await track("request_submitted", {
      requestId: id,
      team,
      priority,
      channel: "api",
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown";
    console.error(`Intake couldn't track request ${id} (${reason}).`);
  }
}

export async function POST(request: Request) {
  return withTrace({ tenant: "api", name: "intake" }, () =>
    fileIntake(request),
  );
}

// Vercel sets the header, with the caller's address first.
function callerAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  return forwarded.split(",")[0].trim() || "unknown";
}

async function fileIntake(request: Request) {
  if (!(await allow(`intake:${callerAddress(request)}`, RATE))) {
    return Response.json({ error: TOO_MANY_CALLS } satisfies ErrorResponse, {
      status: 429,
    });
  }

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

  let created: WorkRequest;
  try {
    created = await intake(result.data.message, taskModel("triage"));
  } catch (error) {
    return toErrorResponse(error);
  }
  await trackFiled(created);
  return Response.json(created satisfies IntakeResponse, { status: 201 });
}
