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

export const START_FAILED =
  "WorkBot couldn't start reading the documents, so nothing was uploaded. Try again later.";

export const MAX_BATCH_FILES = 10;
export const TOO_MANY_FILES = "Choose up to 10 files.";

// Rounded up, so a batch just over the limit doesn't read as equal to it.
function megabytes(bytes: number): string {
  return `${(Math.ceil(bytes / 100_000) / 10).toFixed(1)} MB`;
}

// Why a batch can't be uploaded. The whole batch must fit in one request body.
export function batchProblem(
  files: { name: string; type: string; size: number }[],
): string | undefined {
  if (files.length === 0 || files.length > MAX_BATCH_FILES) {
    return TOO_MANY_FILES;
  }
  const wrong = files.find((file) => !isDocumentType(file.type));
  if (wrong) return `${wrong.name}: ${WRONG_TYPE}`;
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total <= MAX_DOCUMENT_BYTES) return undefined;
  return `These files add up to ${megabytes(total)}; choose up to ${megabytes(MAX_DOCUMENT_BYTES)}.`;
}

// Says why no request was filed. Anyone can read it, so raw errors go to the log.
export type DocumentState = { problem?: string };
