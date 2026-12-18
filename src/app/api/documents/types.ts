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
  .superRefine(({ text, url }, context) => {
    if (text === undefined && url === undefined) {
      context.addIssue({
        code: "custom",
        message: "Send text, a url, or a file under document.",
      });
    }
    if (text !== undefined && url !== undefined) {
      context.addIssue({
        code: "custom",
        message: "Send text or a url, not both.",
      });
    }
  });

export const DocumentsResponseSchema = z.object({
  request: workRequestSchema,
  document: storedDocumentSchema,
});

export type DocumentsBody = z.infer<typeof DocumentsBodySchema>;
export type DocumentsResponse = z.infer<typeof DocumentsResponseSchema>;
