import { z } from "zod";

import { TRANSCRIBE_LANGUAGES } from "@/lib/speech-languages";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

// About 2 minutes of 16 kHz, 16-bit mono WAV, under Vercel's 4.5 MB body limit.
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

// Some multipart bodies add their own few hundred bytes around the audio.
export const MAX_BODY_BYTES = MAX_AUDIO_BYTES + 64 * 1024;

const AUDIO_TYPES = [
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mpeg",
  "audio/mp3",
];

export const TranscribeBodySchema = z.object({
  audio: z
    .instanceof(Blob, { error: "Send the utterance as a WAV file." })
    // Parameters such as ;codecs=1 don't change the format.
    .refine((audio) => AUDIO_TYPES.includes(audio.type.split(";")[0].trim()), {
      error: "The audio must be WAV or MP3.",
    })
    .refine((audio) => audio.size > 0, { error: "The audio is empty." })
    .refine((audio) => audio.size <= MAX_AUDIO_BYTES, {
      error: "The audio is too long: 4 MB at most.",
    }),
  language: z.enum([...TRANSCRIBE_LANGUAGES, "auto"], {
    error: "Language must be a supported ISO 639-1 code or auto.",
  }),
});

export const TranscribeResponseSchema = z.object({ text: z.string() });

export type TranscribeResponse = z.infer<typeof TranscribeResponseSchema>;
