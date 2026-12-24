import { getEnv } from "@/lib/env";

export type AppEnvironment = "production" | "preview" | "development";

export type AppConfig = {
  environment: AppEnvironment;
  commit: string;
  inngest: { eventKey?: string; signingKey?: string };
  alertDailyDollars: number;
  // Providers and model ids that fail on purpose.
  outage: string[];
};

function resolveEnvironment(value: string | undefined): AppEnvironment {
  return value === "production" || value === "preview" ? value : "development";
}

const DEFAULT_ALERT_DOLLARS = 5;

// 0 is valid: it alerts on any spend.
function resolveAlertDollars(value: string | undefined): number {
  const dollars = Number(value?.trim() || NaN);
  return Number.isFinite(dollars) && dollars >= 0
    ? dollars
    : DEFAULT_ALERT_DOLLARS;
}

function resolveOutage(
  value: string | undefined,
  environment: AppEnvironment,
): string[] {
  if (environment === "production") return [];
  return (value ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

export function getConfig(): AppConfig {
  const env = getEnv();
  const environment = resolveEnvironment(env.VERCEL_ENV);
  return {
    environment,
    commit: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "local",
    inngest: {
      eventKey: env.INNGEST_EVENT_KEY || undefined,
      signingKey: env.INNGEST_SIGNING_KEY || undefined,
    },
    alertDailyDollars: resolveAlertDollars(env.ALERT_DAILY_DOLLARS),
    outage: resolveOutage(env.OUTAGE, environment),
  };
}
