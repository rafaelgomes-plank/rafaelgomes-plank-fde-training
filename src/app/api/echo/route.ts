import {
  EchoRequestSchema,
  type EchoResponse,
  type ErrorResponse,
} from "@/app/api/echo/types";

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

  const result = EchoRequestSchema.safeParse(body);
  if (!result.success) {
    return Response.json(
      {
        error: "Invalid input",
        issues: result.error.issues.map((issue) => ({
          path: issue.path.map(String).join("."),
          message: issue.message,
        })),
      } satisfies ErrorResponse,
      { status: 400 },
    );
  }

  return Response.json({
    message: result.data.message,
    receivedAt: new Date().toISOString(),
  } satisfies EchoResponse);
}
