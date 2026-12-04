import { env } from "@/lib/env";

export type AppEnvironment = "production" | "preview" | "development";

function resolveEnvironment(value: string | undefined): AppEnvironment {
  return value === "production" || value === "preview" ? value : "development";
}

export const config = {
  // VERCEL_ENV is unset outside Vercel, so a local machine reports "development".
  environment: resolveEnvironment(env.VERCEL_ENV),
  // VERCEL_GIT_COMMIT_SHA is unset outside Vercel, so a local machine reports "local".
  commit: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "local",
} as const;
