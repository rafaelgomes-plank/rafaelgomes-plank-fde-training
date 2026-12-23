import "server-only";

import { Inngest } from "inngest";

import { getConfig } from "@/lib/config";

const {
  environment,
  inngest: { eventKey, signingKey },
} = getConfig();

// Dev mode, against the dev server from `pnpm inngest`, is only for local runs
// without a signing key: a deployment missing the key fails closed.
export const inngest = new Inngest({
  id: "workbot",
  eventKey,
  signingKey,
  isDev: environment === "development" && !signingKey,
});
