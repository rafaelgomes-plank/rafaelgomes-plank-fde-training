import { InngestTestEngine, mockCtx } from "@inngest/test";
import type { Context } from "inngest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { watch } from "@/inngest/watch";
import { query } from "@/lib/db";
import { listNotifications } from "@/lib/notify";
import { clearInbox, clearTraces } from "@/lib/test-db";
import { recordTrace } from "@/lib/tracing";

async function calls(total: number, failed: number, dollars = 0) {
  for (let i = 0; i < total; i++) {
    await recordTrace({
      tenant: "visitor-1",
      name: "chat",
      model: "claude-haiku-5-5",
      usage: { input_tokens: 10, output_tokens: 5 },
      dollars: i === 0 ? dollars : 0,
      ms: 100,
      error: i < failed ? "APICallError 529" : undefined,
    });
  }
}

// The engine can start a parallel step again before its first run is recorded.
// Inngest doesn't, so each step's work runs once here too.
function stepsOnce() {
  const done = new Map<string, Promise<unknown>>();
  return (ctx: Context.Any) => {
    const run = (id: string, work: () => Promise<unknown>) =>
      ctx.step.run(id, () => {
        const result = done.get(id) ?? work();
        done.set(id, result);
        return result;
      });
    return mockCtx({ ...ctx, step: { ...ctx.step, run } } as Context.Any);
  };
}

function run() {
  return new InngestTestEngine({
    function: watch,
    events: [{ name: "watch/requested", data: {} }],
    transformCtx: stepsOnce(),
  }).execute();
}

async function age(hours: number) {
  await query(
    "UPDATE notifications SET created_at = created_at - make_interval(hours => $1::int)",
    [hours],
  );
}

beforeEach(async () => {
  await clearInbox();
  await clearTraces();
  vi.stubEnv("ALERT_DAILY_DOLLARS", "");
});

describe("watch", () => {
  it("alerts ops when 2 of 11 calls failed and the day's spend is over the limit", async () => {
    await calls(11, 2, 6);

    const { result, ctx, error } = await run();

    expect(error).toBeUndefined();
    expect(result).toEqual({ alerts: 2 });
    expect(vi.mocked(ctx.step.run).mock.calls.map(([id]) => id)).toEqual([
      "check",
      "alert-1",
      "alert-2",
    ]);
    const alert = { recipient: "ops", link: "/admin/traces" };
    const sent = await listNotifications();
    expect(sent).toHaveLength(2);
    expect(sent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ...alert,
          message: "19% of model calls failed in the last hour (2 of 11).",
        }),
        expect.objectContaining({
          ...alert,
          message:
            "Model spend reached $6.00 in the last 24 hours, over the $5 limit.",
        }),
      ]),
    );
  });

  it("sends each alert again only after 24 hours", async () => {
    await calls(11, 2, 6);

    await run();
    await run();
    expect(await listNotifications()).toHaveLength(2);

    await age(23);
    await run();
    expect(await listNotifications()).toHaveLength(2);

    // The traces keep their dates, so both problems remain.
    await age(2);
    await run();
    expect(await listNotifications()).toHaveLength(4);
  });

  it("doesn't say 10% for 11 failures in 105 calls", async () => {
    await calls(105, 11);

    await run();

    expect(await listNotifications()).toEqual([
      expect.objectContaining({
        message: "11% of model calls failed in the last hour (11 of 105).",
      }),
    ]);
  });
});
