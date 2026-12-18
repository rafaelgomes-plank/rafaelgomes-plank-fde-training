import "server-only";

import { getEnv } from "@/lib/env";
import {
  postToProvider,
  SpeechProviderError,
  SpeechUnavailableError,
} from "@/lib/speech-provider";
import type { SpeakLanguage } from "@/lib/speech-languages";

export const CARTESIA_TTS_URL = "https://api.cartesia.ai/tts/bytes";
export const CARTESIA_VERSION = "2026-08-14";
export const CARTESIA_MODEL = "sonic-3.6";
// Skylar, an en-US voice Cartesia suggests for voice agents.
export const CARTESIA_VOICE_ID = "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4";

// One line of WorkBot's, as mp3.
export async function speak(
  text: string,
  language: SpeakLanguage,
): Promise<ArrayBuffer> {
  const key = getEnv().CARTESIA_API_KEY;
  if (!key) throw new SpeechUnavailableError("Cartesia");
  const response = await postToProvider("Cartesia", CARTESIA_TTS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Cartesia-Version": CARTESIA_VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model_id: CARTESIA_MODEL,
      transcript: text,
      voice: { mode: "id", id: CARTESIA_VOICE_ID },
      language,
      output_format: { container: "mp3", sample_rate: 44100, bit_rate: 128000 },
    }),
  });
  const audio = await response.arrayBuffer().catch(() => null);
  if (!audio?.byteLength) {
    throw new SpeechProviderError("Cartesia sent no audio");
  }
  return audio;
}
