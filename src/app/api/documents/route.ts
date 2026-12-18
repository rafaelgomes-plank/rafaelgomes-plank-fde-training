import {
  DocumentsBodySchema,
  type DocumentsResponse,
  type ErrorResponse,
} from "@/app/api/documents/types";
import {
  DocumentInputError,
  documentModel,
  DocumentReadError,
  type DocumentInput,
  ingest,
  NoDocumentModelError,
} from "@/lib/document-intake";
import {
  type DocumentType,
  fileProblem,
  MAX_DOCUMENT_BYTES,
  TOO_LARGE,
} from "@/lib/document-limits";
import {
  REQUEST_STORE_FULL_MESSAGE,
  RequestStoreFullError,
} from "@/lib/request-errors";
import { toRequestValidationIssues } from "@/lib/validation";

// Seconds a filing may take, for its 2 model calls.
export const maxDuration = 120;

// TODO(auth): require an authenticated caller.

// Room for the form's own bytes around the file.
const FORM_OVERHEAD = 64 * 1000;

function badBody(error: string): Response {
  return Response.json({ error } satisfies ErrorResponse, { status: 400 });
}

function invalid(path: string, message: string): Response {
  return Response.json(
    {
      error: "Invalid request",
      issues: [{ path, message }],
    } satisfies ErrorResponse,
    { status: 422 },
  );
}

function isMultipart(request: Request): boolean {
  const type = request.headers.get("content-type") ?? "";
  return type.toLowerCase().startsWith("multipart/form-data");
}

// The type and size are checked before the file is read.
async function readForm(request: Request): Promise<DocumentInput | Response> {
  const length = Number(request.headers.get("content-length"));
  if (length > MAX_DOCUMENT_BYTES + FORM_OVERHEAD) {
    return invalid("document", TOO_LARGE);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return badBody("Request body must be valid multipart form data");
  }
  const file = form.get("document");
  if (!(file instanceof File)) {
    return invalid("document", "Attach a file under document.");
  }
  const problem = fileProblem(file);
  if (problem) return invalid("document", problem);
  return {
    file: {
      data: new Uint8Array(await file.arrayBuffer()),
      mediaType: file.type as DocumentType,
      name: file.name,
    },
  };
}

async function readJson(request: Request): Promise<DocumentInput | Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return badBody("Request body must be valid JSON");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return badBody("Request body must be a JSON object");
  }
  const result = DocumentsBodySchema.safeParse(body);
  if (!result.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: toRequestValidationIssues(result.error),
      } satisfies ErrorResponse,
      { status: 422 },
    );
  }
  const { text, url } = result.data;
  return text === undefined ? { url: url as string } : { text };
}

function toErrorResponse(error: unknown): Response {
  if (error instanceof DocumentInputError) {
    return invalid(error.field, error.message);
  }
  if (error instanceof DocumentReadError) {
    console.error(`A document couldn't be read: ${error.message}`);
    return Response.json(
      {
        error: "The document couldn't be read. Try again.",
      } satisfies ErrorResponse,
      { status: 502 },
    );
  }
  if (error instanceof NoDocumentModelError) {
    console.error(`Documents are unavailable: ${error.message}`);
    return Response.json(
      {
        error: "Documents are not available right now",
      } satisfies ErrorResponse,
      { status: 503 },
    );
  }
  if (error instanceof RequestStoreFullError) {
    return Response.json(
      { error: REQUEST_STORE_FULL_MESSAGE } satisfies ErrorResponse,
      { status: 503 },
    );
  }
  throw error;
}

export async function POST(request: Request) {
  const input = isMultipart(request)
    ? await readForm(request)
    : await readJson(request);
  if (input instanceof Response) return input;

  try {
    const filed = await ingest(input, documentModel());
    return Response.json(filed satisfies DocumentsResponse, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
