// The only module that reads process.env.

export function getEnv() {
  return {
    // Server-only: a postgres:// URL, `memory://`, or unset for `.data/pg`.
    DATABASE_URL: process.env.DATABASE_URL,
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
  };
}
