import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { getEnv } from "@/lib/env";
import { posthogServer } from "@/mcp/posthog";

export function timedFetch(ms: number): typeof fetch {
  return (input, init) =>
    fetch(input, { ...init, signal: AbortSignal.timeout(ms) });
}

const { POSTHOG_HOST, POSTHOG_PROJECT_ID, POSTHOG_PERSONAL_KEY } = getEnv();
if (!POSTHOG_PROJECT_ID || !POSTHOG_PERSONAL_KEY) {
  console.error(
    "Set POSTHOG_PROJECT_ID and POSTHOG_PERSONAL_KEY (a personal API key with read access) in .env.local.",
  );
  process.exit(1);
}

void posthogServer({
  host: (POSTHOG_HOST || "https://us.posthog.com").replace(/\/+$/, ""),
  projectId: POSTHOG_PROJECT_ID,
  key: POSTHOG_PERSONAL_KEY,
  fetch: timedFetch(5000),
}).connect(new StdioServerTransport());
