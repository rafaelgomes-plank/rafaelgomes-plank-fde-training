import {
  DocumentsBodySchema,
  type DocumentsResponse,
  type ErrorResponse,
} from "@/app/api/documents/types";
import { BodyTooLargeError, readCapped } from "@/lib/body";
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
  FORM_OVERHEAD,
  MAX_DOCUMENT_BYTES,
  TOO_LARGE,
} from "@/lib/document-limits";
import { allow } from "@/lib/rate-limit";
import {
  REQUEST_STORE_FULL_MESSAGE,
  RequestStoreFullError,
} from "@/lib/request-errors";
import { withTrace } from "@/lib/tracing";
import { toRequestValidationIssues } from "@/lib/validation";

// Seconds a filing may take, for its 2 model calls.
export const maxDuration = 120;

// Uploads one address may send in any 5 minutes.
const RATE = { limit: 20, per: 5 * 60_000 };
const TOO_MANY_UPLOADS =
  "You've uploaded a lot of documents. Try again in a few minutes.";

// TODO(auth): require an authenticated caller.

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

// A body over the limit is refused before it is parsed, whatever its Content-Length says.
async function readBody(
  request: Request,
  limit: number,
  path: string,
): Promise<Uint8Array<ArrayBuffer> | Response> {
  try {
    return await readCapped(request, limit);
  } catch (error) {
    if (error instanceof BodyTooLargeError) return invalid(path, TOO_LARGE);
    return badBody("The request body couldn't be read");
  }
}

// The file's type and size are checked before its bytes are copied out of the form.
async function readForm(request: Request): Promise<DocumentInput | Response> {
  const body = await readBody(
    request,
    MAX_DOCUMENT_BYTES + FORM_OVERHEAD,
    "document",
  );
  if (body instanceof Response) return body;
  let form: FormData;
  try {
    form = await new Response(body, { headers: request.headers }).formData();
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
  const bytes = await readBody(request, MAX_DOCUMENT_BYTES, "");
  if (bytes instanceof Response) return bytes;
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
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
  return result.data;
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

// Vercel puts the caller's address first. Callers without one share a key.
function rateKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  return `documents:${forwarded.split(",")[0].trim()}`;
}

export async function POST(request: Request) {
  if (!(await allow(rateKey(request), RATE))) {
    return Response.json({ error: TOO_MANY_UPLOADS } satisfies ErrorResponse, {
      status: 429,
    });
  }
  return withTrace({ tenant: "api", name: "documents" }, () =>
    fileDocument(request),
  );
}

async function fileDocument(request: Request) {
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
