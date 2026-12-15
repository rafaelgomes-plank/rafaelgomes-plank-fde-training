import {
  CreateRequestBodySchema,
  type CreateRequestResponse,
  type ErrorResponse,
  type ListRequestsResponse,
} from "@/app/api/requests/types";
import { track } from "@/lib/analytics";
import {
  REQUEST_STORE_FULL_MESSAGE,
  RequestStoreFullError,
} from "@/lib/request-errors";
import { createRequest, listRequests } from "@/lib/requests";
import { toRequestValidationIssues } from "@/lib/validation";

// TODO(auth): require an authenticated caller on both methods.

export async function GET() {
  return Response.json({
    requests: await listRequests(),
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

  const { channel, ...input } = result.data;
  try {
    const created = await createRequest(input);
    if (channel) {
      await track("request_submitted", {
        requestId: created.id,
        team: created.team,
        priority: created.priority,
        channel,
      });
    }
    return Response.json(created satisfies CreateRequestResponse, {
      status: 201,
    });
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
