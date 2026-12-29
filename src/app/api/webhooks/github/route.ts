import { createHmac, timingSafeEqual } from "node:crypto";

import {
  DeliverySchema,
  type ErrorResponse,
  type WebhookResponse,
} from "@/app/api/webhooks/github/types";
import { getEnv } from "@/lib/env";
import { saveDelivery } from "@/lib/tickets";
import { toRequestValidationIssues } from "@/lib/validation";

const refuse = (status: number, body: ErrorResponse) =>
  Response.json(body, { status });

function isSigned(body: string, signature: string, secret: string): boolean {
  const hash = createHmac("sha256", secret).update(body).digest("hex");
  const expected = Buffer.from(`sha256=${hash}`);
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function parseJson(text: string): { body: unknown } | undefined {
  try {
    return { body: JSON.parse(text) };
  } catch {
    return undefined;
  }
}

export async function POST(request: Request) {
  const { GITHUB_WEBHOOK_SECRET: secret, GITHUB_REPO: repository } = getEnv();
  if (!secret || !repository) {
    return refuse(503, { error: "The webhook isn't set up" });
  }
  const text = await request.text();
  const signature = request.headers.get("x-hub-signature-256") ?? "";
  if (!isSigned(text, signature, secret)) {
    return refuse(401, { error: "Wrong signature" });
  }
  if (request.headers.get("x-github-event") !== "issues") {
    return new Response(null, { status: 204 });
  }
  const parsed = parseJson(text);
  if (!parsed) return refuse(400, { error: "Request body must be valid JSON" });
  const delivery = DeliverySchema.safeParse(parsed.body);
  if (!delivery.success) {
    return refuse(422, {
      error: "Invalid request",
      issues: toRequestValidationIssues(delivery.error),
    });
  }
  const { action, issue, repository: from } = delivery.data;
  if (from.full_name.toLowerCase() !== repository.toLowerCase()) {
    return new Response(null, { status: 204 });
  }
  const id = await saveDelivery(action, issue, repository);
  return Response.json({ id } satisfies WebhookResponse);
}
