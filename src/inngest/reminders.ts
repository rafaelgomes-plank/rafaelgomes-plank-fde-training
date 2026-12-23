import "server-only";

import { cron } from "inngest";

import { inngest } from "@/inngest/client";
import { INBOX_LINK, waitedMessage } from "@/inngest/document-approval";
import { remindersRequested } from "@/inngest/events";
import { readDocumentSchema, team } from "@/lib/document-request";
import { type InboxItem, waitingSince } from "@/lib/inbox";
import { notifyOnce } from "@/lib/notify";
import { staleRequests } from "@/lib/requests";

const WAITING_HOURS = 24;
const STALE_DAYS = 7;
// Under a day, so the daily run isn't skipped for starting a little early.
const REPEAT_HOURS = 20;

export function checkInMessage(title: string): string {
  return `"${title}" has been open for over a week.`;
}

// A row that no longer fits its schema is skipped, so it can't stop the others.
function teamOf(item: InboxItem): string | undefined {
  const document = readDocumentSchema.safeParse({
    kind: item.kind,
    record: item.record,
    review: item.review ?? [],
    cut: false,
  });
  return document.success ? team(document.data) : undefined;
}

async function findWaiting() {
  const items = await waitingSince(WAITING_HOURS);
  return items.flatMap((item) => {
    const recipient = teamOf(item);
    if (!item.kind || !recipient) return [];
    return [{ id: item.id, kind: item.kind, team: recipient }];
  });
}

async function findStale() {
  const requests = await staleRequests(STALE_DAYS);
  return requests.map(({ id, title, team }) => ({ id, title, team }));
}

export const reminders = inngest.createFunction(
  {
    id: "reminders",
    // One step at a time, so overlapping runs can't both send.
    concurrency: 1,
    triggers: [cron("0 9 * * *"), remindersRequested],
  },
  async ({ step }) => {
    const [waiting, stale] = await Promise.all([
      step.run("find-waiting", findWaiting),
      step.run("find-stale", findStale),
    ]);
    await Promise.all([
      ...waiting.map((item) =>
        step.run(`remind-${item.id}`, () =>
          notifyOnce(
            `remind-${item.id}`,
            REPEAT_HOURS,
            item.team,
            waitedMessage(item.kind),
            INBOX_LINK,
          ),
        ),
      ),
      ...stale.map((request) =>
        step.run(`check-in-${request.id}`, () =>
          notifyOnce(
            `check-in-${request.id}`,
            REPEAT_HOURS,
            request.team,
            checkInMessage(request.title),
            `/requests/${request.id}`,
          ),
        ),
      ),
    ]);
    return { reminded: waiting.length, checkedIn: stale.length };
  },
);
