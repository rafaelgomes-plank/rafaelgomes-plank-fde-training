import "server-only";

import { z } from "zod";

import { getEnv } from "@/lib/env";
import {
  postToProvider,
  SpeechProviderError,
  SpeechUnavailableError,
} from "@/lib/speech-provider";
import type { TranscribeLanguage } from "@/lib/speech-languages";

export const COHERE_TRANSCRIBE_URL =
  "https://api.cohere.com/v2/audio/transcriptions";
export const COHERE_TRANSCRIBE_MODEL = "cohere-transcribe-2.0";

const replySchema = z.object({ text: z.string() });

// Cohere reads the format from the file name.
function extension(audio: Blob): string {
  return /^audio\/(mpeg|mp3)\b/.test(audio.type) ? "mp3" : "wav";
}

// The words in one WAV or MP3 utterance; blank when Cohere heard none.
export async function transcribe(
  audio: Blob,
  language: TranscribeLanguage,
): Promise<string> {
  const key = getEnv().COHERE_API_KEY;
  if (!key) throw new SpeechUnavailableError("Cohere");
  const form = new FormData();
  form.set("model", COHERE_TRANSCRIBE_MODEL);
  form.set("language", language);
  form.set("file", audio, `utterance.${extension(audio)}`);
  const response = await postToProvider("Cohere", COHERE_TRANSCRIBE_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  const parsed = replySchema.safeParse(
    await response.json().catch(() => undefined),
  );
  if (!parsed.success) {
    throw new SpeechProviderError("Cohere sent an unexpected reply");
  }
  return parsed.data.text.trim();
}
