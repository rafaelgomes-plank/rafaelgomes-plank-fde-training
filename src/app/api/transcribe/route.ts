import {
  type ErrorResponse,
  MAX_BODY_BYTES,
  TranscribeBodySchema,
  type TranscribeResponse,
} from "@/app/api/transcribe/types";
import { transcribe } from "@/lib/cohere";
import {
  SpeechProviderError,
  SpeechUnavailableError,
} from "@/lib/speech-provider";
import { toRequestValidationIssues } from "@/lib/validation";

export const maxDuration = 30;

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

export async function POST(request: Request) {
  // Reading the form holds it all in memory, so a large one is refused first.
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) {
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

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      {
        error: "Request body must be multipart form data",
      } satisfies ErrorResponse,
      { status: 400 },
    );
  }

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
