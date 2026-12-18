import "server-only";

import { io } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { after } from "next/server";

import type { DocumentKind } from "@/lib/document-model";
import { getEnv } from "@/lib/env";
import type {
  RequestPriority,
  RequestStatus,
  RequestTeam,
} from "@/lib/request-model";
import { visitorId } from "@/lib/visitor";

const POSTHOG_CAPTURE_URL = "https://us.i.posthog.com/i/v0/e/";
const SEND_TIMEOUT_MS = 5000;

// Properties name records, enum values and amounts only: titles and details can hold
// personal data.
type AnalyticsEvents = {
  request_form_viewed: Record<string, never>;
  request_submitted: {
    requestId: string;
    team: RequestTeam;
    priority: RequestPriority;
    channel: "new_request_form" | "dashboards" | "api" | "voice";
  };
  request_viewed: {
    requestId: string;
    team: RequestTeam;
    status: RequestStatus;
  };
  request_status_changed: {
    requestId: string;
    team: RequestTeam;
    toStatus: RequestStatus;
  };
  request_investigated: { requestId: string; dollars: number };
  recording_attached: { requestId: string; seconds: number };
  document_filed: {
    requestId: string;
    kind: DocumentKind;
    fieldsToReview: number;
  };
};

export type AnalyticsEvent = keyof AnalyticsEvents;

async function send(body: Record<string, unknown>): Promise<void> {
  try {
    const response = await fetch(POSTHOG_CAPTURE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });

    if (!response.ok) throw new Error(`PostHog answered ${response.status}`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown";
    console.error(
      `Analytics: couldn't send ${String(body.event)} (${reason}).`,
    );
  }
}

// API callers have no visitor cookie, so each call counts as a new visitor.
function apiCallerId(properties: object): string | undefined {
  if (!("channel" in properties) || properties.channel !== "api") return;
  return crypto.randomUUID();
}

// Sends one event to PostHog after the response, as the current visitor.
// Does nothing without a POSTHOG_KEY or, outside the API channel, a visitor
// cookie, and never throws.
export async function track<E extends AnalyticsEvent>(
  event: E,
  properties: AnalyticsEvents[E],
): Promise<void> {
  try {
    // Read the cookie first, so a page that tracks is rendered per request
    // even when the key is only set at runtime.
    const visitor = (await visitorId()) ?? apiCallerId(properties);
    const { POSTHOG_KEY } = getEnv();
    if (!POSTHOG_KEY || !visitor) return;

    // Sending reads the clock: wait for a real request, never a prerender.
    await io();

    const body = {
      api_key: POSTHOG_KEY,
      event,
      distinct_id: visitor,
      properties,
    };
    after(() => send(body));
  } catch (error) {
    // Next.js's own errors, such as the bail-out from cookies() while
    // prerendering, must reach Next.js.
    unstable_rethrow(error);
    const reason = error instanceof Error ? error.message : "unknown";
    console.error(`Analytics: couldn't track ${event} (${reason}).`);
  }
}

// Sends a page-view event. It reads the visitor cookie, so render it inside
// a Suspense boundary.
export async function Track<E extends AnalyticsEvent>({
  event,
  properties,
}: {
  event: E;
  properties: AnalyticsEvents[E];
}) {
  await track(event, properties);
  return null;
}
