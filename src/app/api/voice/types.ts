import { z } from "zod";

import { workRequestSchema } from "@/lib/request-model";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

export const MAX_CALLER_WORDS = 10_000;

const TurnSchema = z.object({
  speaker: z.enum(["caller", "workbot"], {
    error: "Speaker must be caller or workbot.",
  }),
  text: z
    .string({ error: "Enter what was said." })
    .trim()
    .min(1, { error: "Enter what was said." }),
});

function callerLength(turns: z.infer<typeof TurnSchema>[]): number {
  return turns
    .filter((turn) => turn.speaker === "caller")
    .reduce((total, turn) => total + turn.text.length, 0);
}

export const VoiceBodySchema = z.object({
  turns: z
    .array(TurnSchema, { error: "Send the call's turns." })
    .refine((turns) => turns.at(-1)?.speaker === "caller", {
      error: "The last turn must be the caller's.",
    })
    .refine((turns) => callerLength(turns) <= MAX_CALLER_WORDS, {
      error: "The call is too long to file: 10,000 characters at most.",
    }),
});

export const VoiceResponseSchema = z.discriminatedUnion("done", [
  z.object({ say: z.string().max(300), done: z.literal(false) }),
  z.object({
    say: z.string().max(300),
    done: z.literal(true),
    request: workRequestSchema,
  }),
]);

export type VoiceBody = z.infer<typeof VoiceBodySchema>;
export type VoiceResponse = z.infer<typeof VoiceResponseSchema>;
