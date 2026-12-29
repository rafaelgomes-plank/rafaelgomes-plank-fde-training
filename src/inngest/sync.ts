import "server-only";

import { cron } from "inngest";

import { inngest } from "@/inngest/client";
import { ticketSyncRequested } from "@/inngest/events";
import {
  mapContacts,
  mapRequests,
  pullTickets,
  reconcileTickets,
} from "@/lib/tickets";

export const sync = inngest.createFunction(
  {
    id: "sync-tickets",
    concurrency: 1,
    triggers: [cron("*/15 * * * *"), ticketSyncRequested],
  },
  async ({ step }) => {
    const pulled = await step.run("pull", pullTickets);
    await step.run("requests", mapRequests);
    await step.run("contacts", mapContacts);
    return pulled;
  },
);

export const reconcile = inngest.createFunction(
  {
    id: "reconcile-tickets",
    concurrency: 1,
    triggers: [cron("0 3 * * *")],
  },
  ({ step }) => step.run("reconcile", reconcileTickets),
);
