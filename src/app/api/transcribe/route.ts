import {
  type ErrorResponse,
  MAX_BODY_BYTES,
  TranscribeBodySchema,
  type TranscribeResponse,
} from "@/app/api/transcribe/types";
import { BodyTooLargeError, readCapped } from "@/lib/body";
import { transcribe } from "@/lib/cohere";
import { allow } from "@/lib/rate-limit";
import {
  SpeechProviderError,
  SpeechUnavailableError,
} from "@/lib/speech-provider";
import { toRequestValidationIssues } from "@/lib/validation";

export const maxDuration = 30;

// Calls one address may make in any 5 minutes.
const RATE = { limit: 60, per: 5 * 60_000 };

// TODO(auth): require an authenticated caller.

function toErrorResponse(error: unknown): Response {
  if (error instanceof SpeechUnavailableError) {
    return Response.json(
      { error: "Transcription is not available" } satisfies ErrorResponse,
      { status: 503 },
    );
  }
  if (error instanceof SpeechProviderError) {
    console.error(`Transcription failed: ${error.message}`);
    return Response.json(
      { error: "The audio couldn't be transcribed" } satisfies ErrorResponse,
      { status: 502 },
    );
  }
  throw error;
}

// Vercel puts the caller's address first. Callers without one share a key.
function rateKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  return `transcribe:${forwarded.split(",")[0].trim() || "unknown"}`;
}

// Reading the form holds it all in memory, so the body is capped first.
async function readForm(request: Request): Promise<FormData | Response> {
  try {
    const body = await readCapped(request, MAX_BODY_BYTES);
    return await new Response(body, { headers: request.headers }).formData();
  } catch (error) {
    if (!(error instanceof BodyTooLargeError)) {
      return Response.json(
        {
          error: "Request body must be multipart form data",
        } satisfies ErrorResponse,
        { status: 400 },
      );
    }
    return Response.json(
      {
        error: "Invalid request",
        issues: [
          { path: "audio", message: "The audio is too long: 4 MB at most." },
        ],
      } satisfies ErrorResponse,
      { status: 422 },
    );
  }
}

export async function POST(request: Request) {
  if (!(await allow(rateKey(request), RATE))) {
    return Response.json(
      {
        error: "Too many transcriptions. Try again in a few minutes.",
      } satisfies ErrorResponse,
      { status: 429 },
    );
  }

  const form = await readForm(request);
  if (form instanceof Response) return form;

  const result = TranscribeBodySchema.safeParse({
    audio: form.get("audio"),
    language: form.get("language"),
  });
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
    const text = await transcribe(result.data.audio, result.data.language);
    return Response.json({ text } satisfies TranscribeResponse);
  } catch (error) {
    return toErrorResponse(error);
  }
}
