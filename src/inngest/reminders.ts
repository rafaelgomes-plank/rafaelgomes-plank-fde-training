import "server-only";

import { cron } from "inngest";

import { inngest } from "@/inngest/client";
import { INBOX_LINK, waitedMessage } from "@/inngest/document-approval";
import { remindersRequested } from "@/inngest/events";
import { readDocumentSchema, team } from "@/lib/document-request";
import { type InboxItem, waitingSince } from "@/lib/inbox";
import { notify } from "@/lib/notify";
import { staleRequests } from "@/lib/requests";

const WAITING_HOURS = 24;
const STALE_DAYS = 7;

export function checkInMessage(title: string): string {
  return `"${title}" has been open for over a week.`;
}

function teamOf(item: InboxItem): string {
  return team(
    readDocumentSchema.parse({
      kind: item.kind,
      record: item.record,
      review: item.review ?? [],
      cut: false,
    }),
  );
}

async function findWaiting() {
  const items = await waitingSince(WAITING_HOURS);
  return items.flatMap((item) =>
    item.kind ? [{ id: item.id, kind: item.kind, team: teamOf(item) }] : [],
  );
}

async function findStale() {
  const requests = await staleRequests(STALE_DAYS);
  return requests.map(({ id, title, team }) => ({ id, title, team }));
}

export const reminders = inngest.createFunction(
  {
    id: "reminders",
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
          notify(item.team, waitedMessage(item.kind), INBOX_LINK),
        ),
      ),
      ...stale.map((request) =>
        step.run(`check-in-${request.id}`, () =>
          notify(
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
