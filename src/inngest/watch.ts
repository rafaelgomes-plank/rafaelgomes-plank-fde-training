import "server-only";

import { cron } from "inngest";

import { inngest } from "@/inngest/client";
import { watchRequested } from "@/inngest/events";
import { getConfig } from "@/lib/config";
import { notify } from "@/lib/notify";
import { type TraceTotals, traceTotals } from "@/lib/tracing";

const OPS = "ops";
const TRACES_LINK = "/admin/traces";
const MIN_CALLS = 10;
const MAX_FAILED_PERCENT = 10;

function failureAlert({ calls, failed }: TraceTotals): string[] {
  if (calls < MIN_CALLS || failed * 100 <= calls * MAX_FAILED_PERCENT) {
    return [];
  }
  const percent = Math.round((failed / calls) * 100);
  return [
    `${percent}% of model calls failed in the last hour (${failed} of ${calls}).`,
  ];
}

function spendAlert({ dollars }: TraceTotals, limit: number): string[] {
  if (dollars <= limit) return [];
  const shown = Number.isInteger(limit) ? limit : limit.toFixed(2);
  return [
    `Model spend reached $${dollars.toFixed(2)} in the last 24 hours, over the $${shown} limit.`,
  ];
}

async function check(): Promise<string[]> {
  const [hour, day] = await Promise.all([traceTotals(1), traceTotals(24)]);
  return [
    ...failureAlert(hour),
    ...spendAlert(day, getConfig().alertDailyDollars),
  ];
}

export const watch = inngest.createFunction(
  { id: "watch", triggers: [cron("0 * * * *"), watchRequested] },
  async ({ step }) => {
    const alerts = await step.run("check", check);
    await Promise.all(
      alerts.map((message, i) =>
        step.run(`alert-${i + 1}`, () => notify(OPS, message, TRACES_LINK)),
      ),
    );
    return { alerts: alerts.length };
  },
);
