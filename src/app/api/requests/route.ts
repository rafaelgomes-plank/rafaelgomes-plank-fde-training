import { connection } from "next/server";

import {
  CreateRequestBodySchema,
  type CreateRequestResponse,
  type ErrorResponse,
  type ListRequestsResponse,
} from "@/app/api/requests/types";
import {
  REQUEST_STORE_FULL_MESSAGE,
  RequestStoreFullError,
} from "@/lib/request-errors";
import { createRequest, listRequests } from "@/lib/requests";
import { toRequestValidationIssues } from "@/lib/validation";

// TODO(auth): require an authenticated caller on both methods. Until then
// anyone can list and create requests here, as with the new request form.

export async function GET() {
  // Read on every call instead of serving a list prerendered at build time.
  await connection();
  return Response.json({
    requests: listRequests(),
  } satisfies ListRequestsResponse);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Request body must be valid JSON" } satisfies ErrorResponse,
      { status: 400 },
    );
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json(
      { error: "Request body must be a JSON object" } satisfies ErrorResponse,
      { status: 400 },
    );
  }

  const result = CreateRequestBodySchema.safeParse(body);
  if (!result.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: toRequestValidationIssues(result.error),
      } satisfies ErrorResponse,
      { status: 422 },
    );
  }

  try {
    return Response.json(
      createRequest(result.data) satisfies CreateRequestResponse,
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof RequestStoreFullError) {
      return Response.json(
        { error: REQUEST_STORE_FULL_MESSAGE } satisfies ErrorResponse,
        { status: 503 },
      );
    }
    throw error;
  }
}
