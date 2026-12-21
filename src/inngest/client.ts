import "server-only";

import { Inngest } from "inngest";

import { getConfig } from "@/lib/config";

const { eventKey, signingKey } = getConfig().inngest;

// No signing key means dev mode, against the dev server from `pnpm inngest`.
export const inngest = new Inngest({
  id: "workbot",
  eventKey,
  signingKey,
  isDev: !signingKey,
});
