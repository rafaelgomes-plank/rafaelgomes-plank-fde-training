import "server-only";

import { cron } from "inngest";

import { inngest } from "@/inngest/client";
import { watchRequested } from "@/inngest/events";
import { getConfig } from "@/lib/config";
import { notifyOnce } from "@/lib/notify";
import { type TraceTotals, traceTotals } from "@/lib/tracing";

const OPS = "ops";
const TRACES_LINK = "/admin/traces";
const MIN_CALLS = 10;
const MAX_FAILED_PERCENT = 10;
const REPEAT_HOURS = 24;

type Alert = { topic: string; message: string };

function failureAlert({ calls, failed }: TraceTotals): Alert[] {
  if (calls < MIN_CALLS || failed * 100 <= calls * MAX_FAILED_PERCENT) {
    return [];
  }
  // Rounded up, so a rate over the limit never reads as the limit.
  const percent = Math.ceil((failed * 100) / calls);
  const message = `${percent}% of model calls failed in the last hour (${failed} of ${calls}).`;
  return [{ topic: "failures", message }];
}

function spendAlert({ dollars }: TraceTotals, limit: number): Alert[] {
  if (dollars <= limit) return [];
  const shown = Number.isInteger(limit) ? limit : limit.toFixed(2);
  const message = `Model spend reached $${dollars.toFixed(2)} in the last 24 hours, over the $${shown} limit.`;
  return [{ topic: "spend", message }];
}

async function check(): Promise<Alert[]> {
  const [hour, day] = await Promise.all([traceTotals(1), traceTotals(24)]);
  return [
    ...failureAlert(hour),
    ...spendAlert(day, getConfig().alertDailyDollars),
  ];
}

export const watch = inngest.createFunction(
  {
    id: "watch",
    // One step at a time, so overlapping runs can't both send.
    concurrency: 1,
    triggers: [cron("0 * * * *"), watchRequested],
  },
  async ({ step }) => {
    const alerts = await step.run("check", check);
    await Promise.all(
      alerts.map(({ topic, message }, i) =>
        step.run(`alert-${i + 1}`, () =>
          notifyOnce(topic, REPEAT_HOURS, OPS, message, TRACES_LINK),
        ),
      ),
    );
    return { alerts: alerts.length };
  },
);
