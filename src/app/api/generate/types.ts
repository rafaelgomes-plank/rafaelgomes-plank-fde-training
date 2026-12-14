import { z } from "zod";

import { catalog } from "@/lib/catalog";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

export const MAX_PROMPT_LENGTH = 2000;
export const MAX_PAGE_ELEMENTS = 500;
export const MAX_PAGE_LENGTH = 100_000;

// Loose: `visible`, `on`, `repeat` and the like go to the model as they are.
const ElementSchema = z.looseObject({
  type: z.enum(Object.keys(catalog.data.components), {
    error: "Use a component from the catalog.",
  }),
  props: z.record(z.string(), z.unknown()),
  children: z.array(z.string()).optional(),
});

// Only the shape, so a page with a small flaw can still be edited.
const CurrentSpecSchema = z
  .object({
    root: z.string(),
    elements: z
      .record(z.string(), ElementSchema)
      .refine((elements) => Object.keys(elements).length <= MAX_PAGE_ELEMENTS, {
        error: `The page must have ${MAX_PAGE_ELEMENTS} elements or fewer.`,
      }),
    state: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((page) => JSON.stringify(page).length <= MAX_PAGE_LENGTH, {
    error: "The page is too large.",
  });

export const GenerateRequestSchema = z.object({
  prompt: z
    .string({ error: "Describe the page." })
    .trim()
    .min(1, { error: "Describe the page." })
    .max(MAX_PROMPT_LENGTH, {
      error: `The description must be ${MAX_PROMPT_LENGTH.toLocaleString("en-US")} characters or fewer.`,
    }),
  currentSpec: CurrentSpecSchema.optional(),
});

export type GenerateRequest = z.infer<typeof GenerateRequestSchema>;
