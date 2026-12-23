import { type ErrorResponse, SpeakBodySchema } from "@/app/api/speak/types";
import { speak } from "@/lib/cartesia";
import { allow } from "@/lib/rate-limit";
import {
  SpeechProviderError,
  SpeechUnavailableError,
} from "@/lib/speech-provider";
import { toRequestValidationIssues } from "@/lib/validation";

export const maxDuration = 30;

// Lines one address may have spoken in any 5 minutes.
const RATE = { limit: 60, per: 5 * 60_000 };
const TOO_MANY_LINES = "Too many lines at once. Try again in a few minutes.";

// TODO(auth): require an authenticated caller.

// Vercel puts the caller's address first. Callers without one share a key.
function rateKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const address = forwarded?.split(",")[0].trim();
  return `speak:${address || "unknown"}`;
}

function toErrorResponse(error: unknown): Response {
  if (error instanceof SpeechUnavailableError) {
    return Response.json(
      { error: "Speech is not available" } satisfies ErrorResponse,
      { status: 503 },
    );
  }
  if (error instanceof SpeechProviderError) {
    console.error(`Speech failed: ${error.message}`);
    return Response.json(
      { error: "The line couldn't be spoken" } satisfies ErrorResponse,
      { status: 502 },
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

  const result = SpeakBodySchema.safeParse(body);
  if (!result.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: toRequestValidationIssues(result.error),
      } satisfies ErrorResponse,
      { status: 422 },
    );
  }

  if (!(await allow(rateKey(request), RATE))) {
    return Response.json({ error: TOO_MANY_LINES } satisfies ErrorResponse, {
      status: 429,
    });
  }

  try {
    const audio = await speak(result.data.text, result.data.language);
    return new Response(audio, { headers: { "Content-Type": "audio/mpeg" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
