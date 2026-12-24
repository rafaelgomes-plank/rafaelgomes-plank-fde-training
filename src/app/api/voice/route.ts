import { after } from "next/server";

import {
  type ErrorResponse,
  VoiceBodySchema,
  type VoiceResponse,
} from "@/app/api/voice/types";
import { track } from "@/lib/analytics";
import { InvalidTriageError } from "@/lib/intake";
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
import { NO_VISITOR, visitorId } from "@/lib/visitor";
import { InvalidVoiceError, voiceTurn, type VoiceReply } from "@/lib/voice";

// Seconds a turn may take: the model's line, then intake's triage.
export const maxDuration = 60;

// Calls one address may make in any 5 minutes.
const RATE = { limit: 60, per: 5 * 60_000 };
const TOO_MANY_CALLS = "Too many voice calls. Try again in a few minutes.";

// TODO(auth): require an authenticated caller.

function toErrorResponse(error: unknown): Response {
  if (
    error instanceof InvalidVoiceError ||
    error instanceof InvalidTriageError
  ) {
    // The message can quote the caller's words.
    console.error(`Voice got an unusable answer (${error.name}).`);
    return Response.json(
      {
        error: "WorkBot's answer couldn't be used. Try again.",
      } satisfies ErrorResponse,
      { status: 502 },
    );
  }
  if (error instanceof ChatUnavailableError) {
    console.error(`Voice is unavailable: ${error.message}`);
    return Response.json(
      { error: "Voice is not available right now" } satisfies ErrorResponse,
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

// Vercel sets the header. Callers without it share one key.
function callerAddress(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0].trim() || "unknown";
}

// The request is already stored, so a failure here must not fail the call,
// and the caller doesn't wait for it.
async function trackFiled({ id, team, priority }: WorkRequest) {
  try {
    await track("request_submitted", {
      requestId: id,
      team,
      priority,
      channel: "voice",
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown";
    console.error(`Voice couldn't track request ${id} (${reason}).`);
  }
}

export async function POST(request: Request) {
  const visitor = await visitorId();
  if (!visitor) {
    return Response.json({ error: NO_VISITOR } satisfies ErrorResponse, {
      status: 400,
    });
  }
  return withTrace({ tenant: visitor, name: "voice" }, () => voice(request));
}

async function voice(request: Request) {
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

  const result = VoiceBodySchema.safeParse(body);
  if (!result.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: toRequestValidationIssues(result.error),
      } satisfies ErrorResponse,
      { status: 422 },
    );
  }

  if (!(await allow(`voice:${callerAddress(request)}`, RATE))) {
    return Response.json({ error: TOO_MANY_CALLS } satisfies ErrorResponse, {
      status: 429,
    });
  }

  let reply: VoiceReply;
  try {
    reply = await voiceTurn(result.data.turns, taskModel("triage"));
  } catch (error) {
    return toErrorResponse(error);
  }
  if (!reply.done) return Response.json(reply satisfies VoiceResponse);
  after(() => trackFiled(reply.request));
  return Response.json(reply satisfies VoiceResponse, { status: 201 });
}
