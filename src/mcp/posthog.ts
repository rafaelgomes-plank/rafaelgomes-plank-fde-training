import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export type PostHogApi = {
  // No trailing slash.
  host: string;
  projectId: string;
  // Personal API key, not the phc_ project key.
  key: string;
  fetch: typeof fetch;
};

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const DEFAULT_MINUTES = 5;
const MAX_EVENT_DEFINITIONS = 500;

type RawEvent = {
  event: string;
  distinct_id: string;
  timestamp: string;
  properties?: Record<string, unknown>;
};

type RawEventDefinition = { name: string; last_seen_at: string | null };

function text(value: unknown, isError = false) {
  const json = typeof value === "string" ? value : JSON.stringify(value);
  return { isError, content: [{ type: "text" as const, text: json }] };
}

async function run(work: () => Promise<unknown>) {
  try {
    return text(await work());
  } catch (error) {
    return text(error instanceof Error ? error.message : String(error), true);
  }
}

function ownProperties(properties: Record<string, unknown> = {}) {
  return Object.fromEntries(
    Object.entries(properties).filter(([name]) => !name.startsWith("$")),
  );
}

function toEvent(raw: RawEvent) {
  return {
    event: raw.event,
    visitor: raw.distinct_id,
    timestamp: raw.timestamp,
    properties: ownProperties(raw.properties),
  };
}

export function posthogServer(api: PostHogApi) {
  async function get<T>(
    path: string,
    params: Record<string, string | number | undefined>,
  ): Promise<T> {
    const url = new URL(`${api.host}/api/projects/${api.projectId}/${path}/`);
    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }
    const response = await api.fetch(url, {
      headers: { Authorization: `Bearer ${api.key}` },
    });
    if (!response.ok) throw new Error(`PostHog answered ${response.status}`);
    return (await response.json()) as T;
  }

  const getEvents = (params: Record<string, string | number | undefined>) =>
    get<{ results: RawEvent[] }>("events", params).then(({ results }) =>
      results.map(toEvent),
    );

  const server = new McpServer({ name: "posthog", version: "1.0.0" });

  server.registerTool(
    "get-events",
    {
      description:
        "Lists the latest events, newest first, without PostHog's $ properties.",
      inputSchema: {
        event: z.string().optional(),
        visitor: z.string().optional().describe("The distinct id."),
        after: z.iso
          .datetime({ offset: true })
          .optional()
          .describe("Only events after this ISO 8601 time."),
        before: z.iso
          .datetime({ offset: true })
          .optional()
          .describe("Only events before this ISO 8601 time."),
        limit: z.int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
      },
    },
    ({ event, visitor, after, before, limit }) =>
      run(async () => ({
        events: await getEvents({
          event,
          distinct_id: visitor,
          after,
          before,
          limit,
        }),
      })),
  );

  server.registerTool(
    "get-event-definitions",
    {
      description:
        "Lists the event names PostHog has seen, with when each was last seen.",
    },
    () =>
      run(async () => {
        const { results } = await get<{ results: RawEventDefinition[] }>(
          "event_definitions",
          { limit: MAX_EVENT_DEFINITIONS },
        );
        return {
          events: results.map((d) => ({
            name: d.name,
            lastSeenAt: d.last_seen_at,
          })),
        };
      }),
  );

  server.registerTool(
    "check-event-fired",
    {
      description: `Says in one sentence whether an event was captured in the last N minutes (default ${DEFAULT_MINUTES}).`,
      inputSchema: {
        event: z.string(),
        minutes: z.number().positive().default(DEFAULT_MINUTES),
      },
    },
    ({ event, minutes }) =>
      run(async () => {
        const since = new Date(Date.now() - minutes * 60_000);
        const [latest] = await getEvents({
          event,
          after: since.toISOString(),
          limit: 1,
        });
        const window = `the last ${minutes} minute${minutes === 1 ? "" : "s"}`;
        return latest
          ? `Yes: ${event} was captured in ${window}, most recently at ${latest.timestamp}.`
          : `No: ${event} was not captured in ${window}.`;
      }),
  );

  return server;
}
