// The only module that reads process.env.

export function getEnv() {
  return {
    // Server-only: a postgres:// URL, `memory://`, or unset for `.data/pg`.
    DATABASE_URL: process.env.DATABASE_URL,
    // Server-only: the PostHog project key. Unset turns analytics off.
    POSTHOG_KEY: process.env.POSTHOG_KEY,
    // Server-only: LLM provider keys. Unset fails only the provider that streams.
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    // Server-only: `task=provider/size` pairs that replace a task's first model. Unset uses the table in routing.ts.
    ROUTES: process.env.ROUTES,
    // Server-only: providers or model ids that fail on purpose, to rehearse an outage. Production ignores it.
    OUTAGE: process.env.OUTAGE,
    // Server-only: the Brave Search key. Unset leaves out the web_search tool.
    BRAVE_SEARCH_KEY: process.env.BRAVE_SEARCH_KEY,
    // Server-only: the Voyage AI key. Unset makes knowledge base search use words only.
    VOYAGE_API_KEY: process.env.VOYAGE_API_KEY,
    // Server-only: the Firecrawl key. Unset makes the scraper fetch pages itself, without their JavaScript.
    FIRECRAWL_API_KEY: process.env.FIRECRAWL_API_KEY,
    // Server-only: speech provider keys. Unset makes voice calls use the browser's own speech.
    COHERE_API_KEY: process.env.COHERE_API_KEY,
    CARTESIA_API_KEY: process.env.CARTESIA_API_KEY,
    // Server-only: Inngest Cloud's keys. Unset runs the workflows against the local dev server.
    INNGEST_EVENT_KEY: process.env.INNGEST_EVENT_KEY,
    INNGEST_SIGNING_KEY: process.env.INNGEST_SIGNING_KEY,
    // Server-only: a GitHub token and the `owner/repo` whose issues are the tickets. Either unset turns ticketing off.
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    GITHUB_REPO: process.env.GITHUB_REPO,
    // For cli/probe.ts only, and deleted with it.
    COMPOSIO_API_KEY: process.env.COMPOSIO_API_KEY,
    COMPOSIO_CONNECTION: process.env.COMPOSIO_CONNECTION,
    COMPOSIO_USER: process.env.COMPOSIO_USER,
    NANGO_API_KEY: process.env.NANGO_API_KEY,
    NANGO_CONNECTION: process.env.NANGO_CONNECTION,
    // Server-only: the 24-hour spend, in dollars, that alerts ops. Unset uses 5.
    ALERT_DAILY_DOLLARS: process.env.ALERT_DAILY_DOLLARS,
    // PostHog MCP server only.
    POSTHOG_HOST: process.env.POSTHOG_HOST,
    POSTHOG_PROJECT_ID: process.env.POSTHOG_PROJECT_ID,
    POSTHOG_PERSONAL_KEY: process.env.POSTHOG_PERSONAL_KEY,
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
  };
}

// What the `claude` CLI needs to find its login and reach the network; server secrets stay out.
const CLAUDE_CLI_ENV = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "LANG",
  "LC_ALL",
  "CLAUDE_CONFIG_DIR",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "NO_PROXY",
  "NODE_EXTRA_CA_CERTS",
];

export function getClaudeCliEnv(): NodeJS.ProcessEnv {
  const env: Record<string, string> = Object.fromEntries(
    CLAUDE_CLI_ENV.flatMap((name) => {
      const value = process.env[name];
      return value === undefined ? [] : [[name, value]];
    }),
  );
  return env as NodeJS.ProcessEnv;
}
