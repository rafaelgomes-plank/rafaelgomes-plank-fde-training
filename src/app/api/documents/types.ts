import { z } from "zod";

import { storedDocumentSchema } from "@/lib/document-model";
import { workRequestSchema } from "@/lib/request-model";

export { ErrorResponseSchema, type ErrorResponse } from "@/lib/api-errors";

// The JSON body: exactly one of `text` or `url`. A file comes as multipart form data.
export const DocumentsBodySchema = z
  .object({
    text: z
      .string({ error: "Text must be a string." })
      .trim()
      .min(1, { error: "Enter the document's text." })
      .optional(),
    url: z
      .url({
        protocol: /^https?$/,
        error: "Enter an http or https URL.",
      })
      .optional(),
  })
  .transform(({ text, url }, context): { text: string } | { url: string } => {
    if (text !== undefined && url !== undefined) {
      context.addIssue({
        code: "custom",
        message: "Send text or a url, not both.",
      });
      return z.NEVER;
    }
    if (text !== undefined) return { text };
    if (url !== undefined) return { url };
    context.addIssue({
      code: "custom",
      message: "Send text, a url, or a file under document.",
    });
    return z.NEVER;
  });

export const DocumentsResponseSchema = z.object({
  request: workRequestSchema,
  document: storedDocumentSchema,
});

export type DocumentsBody = z.input<typeof DocumentsBodySchema>;
export type DocumentsResponse = z.infer<typeof DocumentsResponseSchema>;
