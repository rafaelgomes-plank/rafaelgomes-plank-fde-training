import { getEnv } from "@/lib/env";

export type AppEnvironment = "production" | "preview" | "development";

export type AppConfig = {
  environment: AppEnvironment;
  commit: string;
  inngest: { eventKey?: string; signingKey?: string };
};

function resolveEnvironment(value: string | undefined): AppEnvironment {
  return value === "production" || value === "preview" ? value : "development";
}

export function getConfig(): AppConfig {
  const env = getEnv();
  return {
    environment: resolveEnvironment(env.VERCEL_ENV),
    commit: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "local",
    inngest: {
      eventKey: env.INNGEST_EVENT_KEY || undefined,
      signingKey: env.INNGEST_SIGNING_KEY || undefined,
    },
  };
}
