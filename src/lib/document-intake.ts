import "server-only";

import type { LanguageModel } from "ai";

import { track } from "@/lib/analytics";
import { ChatUnavailableError } from "@/lib/chat";
import { classify } from "@/lib/classify";
import {
  DOCUMENT_READ_FAILED,
  type DocumentState,
  type DocumentType,
  fileProblem,
  NO_DOCUMENT_MODEL,
} from "@/lib/document-limits";
import { schemas } from "@/lib/document-model";
import { type ReadDocument, toRequest } from "@/lib/document-request";
import {
  fileDocument,
  type FiledDocument,
  newDocumentSchema,
} from "@/lib/documents";
import {
  extract,
  ExtractError,
  extractionModel,
  readUrl,
  type Resolved,
} from "@/lib/extract";
import {
  REQUEST_STORE_FULL_MESSAGE,
  RequestStoreFullError,
} from "@/lib/request-errors";
import { checkDocument } from "@/lib/rules";
import { checkPublic, WebError } from "@/lib/web";

export type DocumentInput =
  | { text: string }
  | { url: string }
  | { file: { data: Uint8Array; mediaType: DocumentType; name: string } };

export const PASTED_TEXT = "Pasted text";
// The same for every failure, so a caller can't map hosts from the reason.
export const URL_UNREADABLE = "That address can't be read.";
const MAX_NAME = 200;
// Under the callers' 120 s, leaving time to save and answer.
const READ_DEADLINE_MS = 110_000;

// The caller's input can't be read; `field` names the part of the body at fault.
export class DocumentInputError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
    this.name = "DocumentInputError";
  }
}

// A model call failed, or its answer couldn't be used.
export class DocumentReadError extends Error {
  constructor(cause: unknown) {
    super((cause as Error)?.message ?? String(cause), { cause });
    this.name = "DocumentReadError";
  }
}

export class NoDocumentModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NoDocumentModelError";
  }
}

export function documentModel(): LanguageModel {
  try {
    return extractionModel();
  } catch (error) {
    if (
      error instanceof ExtractError ||
      error instanceof ChatUnavailableError
    ) {
      throw new NoDocumentModelError(error.message);
    }
    throw error;
  }
}

// A link's credentials, query and fragment can hold secrets.
function withoutSecrets(raw: string): string {
  const url = URL.parse(raw);
  // An address that doesn't parse is refused by readPage, so it's never stored.
  return url ? `${url.origin}${url.pathname}` : raw;
}

// By code points, so an emoji is never cut in half.
function documentName(input: DocumentInput): string {
  if ("text" in input) return PASTED_TEXT;
  const name = "url" in input ? withoutSecrets(input.url) : input.file.name;
  return Array.from(name).slice(0, MAX_NAME).join("");
}

async function readPage(url: string): Promise<Resolved> {
  try {
    await checkPublic(url);
    return await readUrl(url);
  } catch (error) {
    if (!(error instanceof WebError)) throw error;
    console.error(`A document's URL couldn't be read: ${error.message}`);
    throw new DocumentInputError("url", URL_UNREADABLE);
  }
}

async function resolve(input: DocumentInput, name: string): Promise<Resolved> {
  if ("text" in input) {
    return { type: "text", text: input.text, origin: PASTED_TEXT };
  }
  if ("url" in input) return readPage(input.url);
  const { data, mediaType } = input.file;
  return { type: "file", data, mediaType, origin: name };
}

function field(input: DocumentInput): string {
  if ("text" in input) return "text";
  if ("url" in input) return "url";
  return "document";
}

async function read(
  source: Resolved,
  model: LanguageModel,
  signal: AbortSignal,
) {
  try {
    const kind = await classify(source, model, signal);
    const extracted = await extract(source, schemas[kind], model, { signal });
    return { kind, ...extracted };
  } catch (error) {
    throw new DocumentReadError(error);
  }
}

// Fails after READ_DEADLINE_MS, even if `work` ignores the signal.
async function withDeadline<T>(
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const { signal } = controller;
  const expired = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  });
  const timer = setTimeout(() => {
    const reason = new Error("Reading the document took too long.");
    controller.abort(new DocumentReadError(reason));
  }, READ_DEADLINE_MS);
  try {
    return await Promise.race([work(signal), expired]);
  } finally {
    clearTimeout(timer);
  }
}

async function trackFiled({ request, document }: FiledDocument) {
  try {
    await track("document_filed", {
      requestId: request.id,
      kind: document.kind,
      fieldsToReview: document.review.length,
    });
  } catch (error) {
    console.error(
      `Tracking document for request ${request.id}: ${(error as Error).message}`,
    );
  }
}

// Names the kind, extracts the record and saves the request with its
// document, only once both model calls have succeeded.
export async function ingest(
  input: DocumentInput,
  model: LanguageModel,
): Promise<FiledDocument> {
  const name = documentName(input);
  const { kind, data, confidence, cut, ...extracted } = await withDeadline(
    async (signal) => {
      const source = await resolve(input, name);
      if (source.type === "text" && !source.text.trim()) {
        throw new DocumentInputError(field(input), "The document has no text.");
      }
      return read(source, model, signal);
    },
  );
  const { review, changes } = checkDocument(kind, data, extracted.review);
  const document = { name, kind, record: data, confidence, review, changes };
  // Checked before saving, so nothing can fail once both rows are stored.
  const stored = newDocumentSchema.safeParse(document);
  if (!stored.success) throw new DocumentReadError(stored.error);
  const request = toRequest({
    kind,
    record: data,
    review,
    cut,
  } as ReadDocument);
  const filed = await fileDocument(request, stored.data);
  // A tracking failure is only logged, since the request is already saved.
  await trackFiled(filed);
  return filed;
}

function sentenceFor(error: unknown): string {
  if (error instanceof NoDocumentModelError) return NO_DOCUMENT_MODEL;
  if (error instanceof RequestStoreFullError) return REQUEST_STORE_FULL_MESSAGE;
  if (error instanceof DocumentInputError) return error.message;
  return DOCUMENT_READ_FAILED;
}

// Never throws: every failure becomes a sentence for the page, and the raw error goes to the log.
export async function fileFromUpload(
  file: File,
): Promise<{ requestId: string } | DocumentState> {
  const problem = fileProblem(file);
  if (problem) return { problem };
  try {
    const model = documentModel();
    const data = new Uint8Array(await file.arrayBuffer());
    const { request } = await ingest(
      { file: { data, mediaType: file.type as DocumentType, name: file.name } },
      model,
    );
    return { requestId: request.id };
  } catch (error) {
    console.error(`Filing a document: ${(error as Error).message}`);
    return { problem: sentenceFor(error) };
  }
}
