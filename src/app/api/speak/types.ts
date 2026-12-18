import { z } from "zod";

import { SPEAK_LANGUAGES } from "@/lib/speech-languages";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

// WorkBot's lines are 300 characters at most (`MAX_SAY_LENGTH`).
export const MAX_SPOKEN_LENGTH = 300;

export const SpeakBodySchema = z.object({
  text: z
    .string({ error: "Enter the line to speak." })
    .trim()
    .min(1, { error: "Enter the line to speak." })
    .max(MAX_SPOKEN_LENGTH, {
      error: "The line is too long: 300 characters at most.",
    }),
  language: z.enum(SPEAK_LANGUAGES, {
    error: "Language must be a supported ISO 639-1 code.",
  }),
});

export type SpeakBody = z.infer<typeof SpeakBodySchema>;
