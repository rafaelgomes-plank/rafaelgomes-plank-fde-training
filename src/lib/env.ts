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
    // PostHog MCP server only.
    POSTHOG_HOST: process.env.POSTHOG_HOST,
    POSTHOG_PROJECT_ID: process.env.POSTHOG_PROJECT_ID,
    POSTHOG_PERSONAL_KEY: process.env.POSTHOG_PERSONAL_KEY,
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
  };
}
