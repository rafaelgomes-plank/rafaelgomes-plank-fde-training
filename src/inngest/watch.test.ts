import { InngestTestEngine } from "@inngest/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { watch } from "@/inngest/watch";
import { listNotifications } from "@/lib/notify";
import { clearInbox, clearTraces } from "@/lib/test-db";
import { recordTrace } from "@/lib/tracing";

beforeEach(async () => {
  await clearInbox();
  await clearTraces();
  vi.stubEnv("ALERT_DAILY_DOLLARS", "");
});

describe("watch", () => {
  it("alerts ops when 2 of 11 calls failed and the day's spend is over the limit", async () => {
    for (let i = 0; i < 11; i++) {
      await recordTrace({
        tenant: "visitor-1",
        name: "chat",
        model: "claude-haiku-5-5",
        usage: { input_tokens: 10, output_tokens: 5 },
        dollars: i === 0 ? 6 : 0,
        ms: 100,
        error: i < 2 ? "APICallError 529" : undefined,
      });
    }
    const engine = new InngestTestEngine({
      function: watch,
      events: [{ name: "watch/requested", data: {} }],
    });

    const { result, ctx, error } = await engine.execute();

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
          message: "18% of model calls failed in the last hour (2 of 11).",
        }),
        expect.objectContaining({
          ...alert,
          message:
            "Model spend reached $6.00 in the last 24 hours, over the $5 limit.",
        }),
      ]),
    );
  });
});
