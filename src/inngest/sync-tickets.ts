import "server-only";

import { cron } from "inngest";

import { inngest } from "@/inngest/client";
import { ticketSyncRequested } from "@/inngest/events";
import { syncTickets } from "@/lib/tickets";

export const syncTicketsRun = inngest.createFunction(
  {
    id: "sync-tickets",
    concurrency: 1,
    triggers: [cron("*/15 * * * *"), ticketSyncRequested],
  },
  ({ step }) => step.run("pull", syncTickets),
);
