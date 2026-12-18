// Shared by the page and the server, which check the same limits.
import { TOO_LARGE } from "@/lib/recording-limits";
import { MAX_DOCUMENT_BYTES } from "@/lib/upload-limits";

export { TOO_LARGE };

export const DOCUMENT_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_ACCEPT = ".pdf,image/png,image/jpeg,image/webp";

export { FORM_OVERHEAD, MAX_DOCUMENT_BYTES } from "@/lib/upload-limits";

export const WRONG_TYPE = "WorkBot can read PDF, PNG, JPEG and WebP files.";
export const NO_DOCUMENT_MODEL =
  "Documents aren't available, because this server has no AI model that can read files.";
export const DOCUMENT_READ_FAILED =
  "WorkBot couldn't read the document. Try again later.";

export function isDocumentType(type: string): type is DocumentType {
  return (DOCUMENT_TYPES as readonly string[]).includes(type);
}

// Why a file can't be filed, checked from its type and size before it is read.
export function fileProblem(file: {
  type: string;
  size: number;
}): string | undefined {
  if (!isDocumentType(file.type)) return WRONG_TYPE;
  if (file.size > MAX_DOCUMENT_BYTES) return TOO_LARGE;
  return undefined;
}

// Says why no request was filed. Anyone can read it, so raw errors go to the log.
export type DocumentState = { problem?: string };
