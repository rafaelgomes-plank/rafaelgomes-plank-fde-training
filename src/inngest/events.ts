import { eventType } from "inngest";
import { z } from "zod";

// A document waits in the inbox under this id.
export const documentReceived = eventType("document/received", {
  schema: z.object({ id: z.uuid() }),
});

// `fields` holds corrected values, by field name, for an approval.
export const documentReviewed = eventType("document/reviewed", {
  schema: z.object({
    id: z.uuid(),
    decision: z.enum(["approved", "rejected"]),
    fields: z.record(z.string(), z.unknown()).optional(),
  }),
});

// Checks the traces for failures and spend now.
export const watchRequested = eventType("watch/requested", {
  schema: z.object({}),
});

// Runs the daily reminders now.
export const remindersRequested = eventType("reminders/requested", {
  schema: z.object({}),
});

// Pulls the changed tickets now.
export const ticketSyncRequested = eventType("tickets/sync-requested", {
  schema: z.object({}),
});
