import { InngestTestEngine, mockCtx } from "@inngest/test";
import type { Context } from "inngest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { INBOX_LINK } from "@/inngest/document-approval";
import { reminders } from "@/inngest/reminders";
import { query } from "@/lib/db";
import { receive, updateItem } from "@/lib/inbox";
import { listNotifications } from "@/lib/notify";
import { RequestStatus, RequestTeam } from "@/lib/request-model";
import { createRequest, updateRequest } from "@/lib/requests";
import { clearInbox, clearRequests } from "@/lib/test-db";

const INVOICE = {
  vendor: "Acme",
  number: "1043",
  issueDate: "2026-12-01",
  dueDate: "2026-12-31",
  currency: "USD",
  lineItems: null,
  subtotal: 1000,
  tax: 200,
  total: 1200,
  paymentTerms: "Net 30",
};

async function waitingInvoice(hours: number) {
  const { id } = await receive({
    data: new Uint8Array([137, 80, 78, 71]),
    name: "scan.png",
    mediaType: "image/png",
  });
  await updateItem(id, {
    kind: "invoice",
    record: INVOICE,
    review: ["total"],
    status: "awaiting_review",
  });
  await query(
    `UPDATE inbox SET waiting_since = now() - make_interval(hours => $2::int)
     WHERE id = $1::uuid`,
    [id, hours],
  );
  return id;
}

async function request(
  title: string,
  days: number,
  status = RequestStatus.Open,
) {
  const { id } = await createRequest({
    title,
    details: "Created for the reminders test.",
    team: RequestTeam.Operations,
  });
  await updateRequest(id, { status });
  await query(
    `UPDATE requests SET created_at = now() - make_interval(days => $2::int)
     WHERE id = $1::uuid`,
    [id, days],
  );
  return id;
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

beforeEach(async () => {
  await clearInbox();
  await clearRequests();
});

describe("reminders", () => {
  it("reminds teams of reviews waiting over a day and checks in on requests open over a week", async () => {
    const late = await waitingInvoice(25);
    await waitingInvoice(2);
    const stale = await request("Fix the loading dock door", 8);
    await request("Order new chairs", 2);
    await request("Repaint the lobby", 8, RequestStatus.Done);
    const engine = new InngestTestEngine({
      function: reminders,
      events: [{ name: "reminders/requested", data: {} }],
      transformCtx: stepsOnce(),
    });

    const { result, ctx, error } = await engine.execute();

    expect(error).toBeUndefined();
    expect(result).toEqual({ reminded: 1, checkedIn: 1 });
    const ids = vi.mocked(ctx.step.run).mock.calls.map(([id]) => id);
    expect(ids).toEqual(
      expect.arrayContaining([`remind-${late}`, `check-in-${stale}`]),
    );
    expect(
      ids.filter((id) => /^(remind|check-in)-/.test(String(id))),
    ).toHaveLength(2);
    expect(await listNotifications()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          recipient: RequestTeam.Finance,
          message: "An invoice has waited over a day for a review.",
          link: INBOX_LINK,
        }),
        expect.objectContaining({
          recipient: RequestTeam.Operations,
          message: '"Fix the loading dock door" has been open for over a week.',
          link: `/requests/${stale}`,
        }),
      ]),
    );
    expect(await listNotifications()).toHaveLength(2);
  });

  it("still reminds the others when a waiting row no longer fits its schema", async () => {
    const broken = await waitingInvoice(25);
    await query(
      `UPDATE inbox SET record = '{"vendor": 7}' WHERE id = $1::uuid`,
      [broken],
    );
    const late = await waitingInvoice(25);
    const engine = new InngestTestEngine({
      function: reminders,
      events: [{ name: "reminders/requested", data: {} }],
      transformCtx: stepsOnce(),
    });

    const { result, ctx, error } = await engine.execute();

    expect(error).toBeUndefined();
    expect(result).toEqual({ reminded: 1, checkedIn: 0 });
    const ids = vi.mocked(ctx.step.run).mock.calls.map(([id]) => id);
    expect(ids).toContain(`remind-${late}`);
    expect(ids).not.toContain(`remind-${broken}`);
  });

  it("sends each reminder again only after 20 hours", async () => {
    await waitingInvoice(25);
    await request("Fix the loading dock door", 8);
    const run = () =>
      new InngestTestEngine({
        function: reminders,
        events: [{ name: "reminders/requested", data: {} }],
        transformCtx: stepsOnce(),
      }).execute();
    const age = (hours: number) =>
      query(
        "UPDATE notifications SET created_at = created_at - make_interval(hours => $1::int)",
        [hours],
      );

    await run();
    await run();
    expect(await listNotifications()).toHaveLength(2);

    await age(19);
    await run();
    expect(await listNotifications()).toHaveLength(2);

    await age(2);
    await run();
    expect(await listNotifications()).toHaveLength(4);
  });
});
