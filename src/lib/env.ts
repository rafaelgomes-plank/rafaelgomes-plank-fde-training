// The only module that reads process.env. Everything else imports from here.
// Values are read on each call, so a server picks up variables set when it starts.

export function getEnv() {
  return {
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
  };
}
