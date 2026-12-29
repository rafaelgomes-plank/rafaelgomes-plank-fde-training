import { InngestTestEngine, mockCtx } from "@inngest/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  documentApproval,
  INBOX_LINK,
  REVIEW_TIMEOUT,
  UPLOADER,
} from "@/inngest/document-approval";
import { scriptedModel } from "@/lib/chat-test-utils";
import { query } from "@/lib/db";
import { listDocuments } from "@/lib/documents";
import { fileOf, getItem, receive, updateItem } from "@/lib/inbox";
import { listNotifications, notify } from "@/lib/notify";
import { listRequests } from "@/lib/requests";
import { taskModel } from "@/lib/routing";
import type { Change } from "@/lib/rules";
import { clearInbox, clearRequests } from "@/lib/test-db";

vi.mock("@/lib/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/routing")>()),
  taskModel: vi.fn(),
}));

// Both keep their real behavior, and let a test count or fail a call.
vi.mock("@/lib/inbox", async (importOriginal) => {
  const inbox = await importOriginal<typeof import("@/lib/inbox")>();
  return { ...inbox, updateItem: vi.fn(inbox.updateItem) };
});
vi.mock("@/lib/notify", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/notify")>();
  return { ...actual, notify: vi.fn(actual.notify) };
});

const INVOICE = {
  vendor: "Acme",
  vendorEmail: null,
  vendorPhone: null,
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

const SURE = Object.fromEntries(Object.keys(INVOICE).map((key) => [key, 0.9]));
const DOUBTFUL = { ...SURE, total: 0.4, dueDate: 0.5 };

type Extraction = {
  record: typeof INVOICE;
  confidence: Record<string, number>;
  review: string[];
  changes?: Change[];
  cut: boolean;
};

const CONFIDENT: Extraction = {
  record: INVOICE,
  confidence: SURE,
  review: [],
  cut: false,
};
const UNSURE: Extraction = {
  record: INVOICE,
  confidence: DOUBTFUL,
  review: ["dueDate", "total"],
  changes: [
    { rule: "large-invoice", field: "review", from: [], to: ["total"] },
  ],
  cut: false,
};

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

async function receiveScan() {
  const item = await receive({
    data: new Uint8Array([137, 80, 78, 71]),
    name: "scan.png",
    mediaType: "image/png",
  });
  return item.id;
}

function received(id: string) {
  return [{ name: "document/received" as const, data: { id } }] as [
    { name: "document/received"; data: { id: string } },
  ];
}

function modelSteps(extraction: Extraction) {
  return [
    { id: "classify", handler: () => "invoice" },
    { id: "extract", handler: () => extraction },
  ];
}

// A mocked `review` step fails the engine's event check, so the step tool is
// replaced instead, with the reviewer's answer.
function afterReview(
  id: string,
  answer: unknown,
  steps: { id: string; handler: () => unknown }[] = [],
) {
  return new InngestTestEngine({
    function: documentApproval,
    events: received(id),
    steps: [...modelSteps(UNSURE), ...steps],
    transformCtx: (raw) => {
      const ctx = mockCtx(raw);
      ctx.step.waitForEvent = vi.fn(async () => answer) as never;
      return ctx;
    },
  });
}

function reviewed(id: string, decision: string, fields?: object) {
  return { name: "document/reviewed", data: { id, decision, fields } };
}

beforeEach(async () => {
  await clearInbox();
  await clearRequests();
  vi.mocked(taskModel).mockReset();
});

describe("document-approval", () => {
  it("files a confident extraction, attaches it and tells the uploader", async () => {
    const id = await receiveScan();
    const engine = new InngestTestEngine({
      function: documentApproval,
      events: received(id),
      steps: modelSteps(CONFIDENT),
    });

    const { result, error } = await engine.execute();

    expect(error).toBeUndefined();
    const [request] = await listRequests();
    expect(result).toEqual({
      id: request.id,
      title: "Invoice 1043 from Acme",
      team: "finance",
    });
    expect(request.team).toBe("finance");
    expect(request.details).not.toContain("Fields to check");
    expect(await listDocuments(request.id)).toEqual([
      expect.objectContaining({
        name: "scan.png",
        kind: "invoice",
        record: INVOICE,
      }),
    ]);
    expect(await getItem(id)).toMatchObject({
      status: "stored",
      requestId: request.id,
    });
    expect(await fileOf(id)).toBeUndefined();
    expect(await listNotifications()).toEqual([
      expect.objectContaining({
        recipient: UPLOADER,
        message: 'Your invoice was filed as "Invoice 1043 from Acme".',
        link: `/requests/${request.id}`,
      }),
    ]);
  });

  it("files a large invoice that was extracted before the rules existed", async () => {
    const id = await receiveScan();
    const engine = new InngestTestEngine({
      function: documentApproval,
      events: received(id),
      steps: modelSteps({ ...CONFIDENT, record: { ...INVOICE, total: 9000 } }),
    });

    await engine.execute();

    expect(await getItem(id)).toMatchObject({ status: "stored" });
  });

  it("pauses a doubtful extraction for a 3-day review", async () => {
    const id = await receiveScan();
    const engine = new InngestTestEngine({
      function: documentApproval,
      events: received(id),
      steps: modelSteps(UNSURE),
    });

    const { ctx } = await engine.executeStep("ask-for-review");

    expect(ctx.step.waitForEvent).toHaveBeenCalledWith("review", {
      event: expect.objectContaining({ name: "document/reviewed" }),
      match: "data.id",
      timeout: REVIEW_TIMEOUT,
    });
    expect(REVIEW_TIMEOUT).toBe("3d");
    expect(await getItem(id)).toMatchObject({
      status: "awaiting_review",
      waitingSince: expect.any(String),
    });
    expect(await listRequests()).toEqual([]);
  });

  it("registers the wait in the same round as asking for review", async () => {
    const id = await receiveScan();
    const engine = new InngestTestEngine({
      function: documentApproval,
      events: received(id),
      steps: modelSteps(UNSURE),
    });

    const { ctx } = await engine.executeStep("ask-for-review");

    expect(ctx.step.waitForEvent).toHaveBeenCalledWith(
      "review",
      expect.objectContaining({ match: "data.id" }),
    );
  });

  it("asks once for review when telling the team fails and is retried", async () => {
    const id = await receiveScan();
    vi.mocked(updateItem).mockClear();
    vi.mocked(notify).mockRejectedValueOnce(new Error("Outbox is down"));
    const engine = new InngestTestEngine({
      function: documentApproval,
      events: received(id),
      steps: modelSteps(UNSURE),
      transformCtx: (raw) => {
        const ctx = mockCtx(raw);
        ctx.step.waitForEvent = vi.fn(async () =>
          reviewed(id, "rejected"),
        ) as never;
        // The test engine doesn't retry a failed step, so this does, once.
        const run = ctx.step.run as (
          name: string,
          work: () => Promise<unknown>,
        ) => Promise<unknown>;
        ctx.step.run = ((name: string, work: () => Promise<unknown>) =>
          run(name, () => work().catch(work))) as never;
        return ctx;
      },
    });

    const { error } = await engine.execute();

    expect(error).toBeUndefined();
    expect(
      vi
        .mocked(updateItem)
        .mock.calls.filter(([, change]) => change.status === "awaiting_review"),
    ).toHaveLength(1);
    expect(
      (await listNotifications()).filter(
        ({ recipient }) => recipient === "finance",
      ),
    ).toEqual([
      expect.objectContaining({
        message:
          "An invoice in the inbox needs a review: check Due date, Total.",
        link: INBOX_LINK,
      }),
    ]);
  });

  // Before #124 `ask-for-review` also told the team and returned nothing, which
  // a run already waiting replays as null.
  it("answers a run whose saved review step has no team", async () => {
    const id = await receiveScan();

    const { error } = await afterReview(id, reviewed(id, "rejected"), [
      { id: "ask-for-review", handler: () => null },
    ]).execute();

    expect(error).toBeUndefined();
    expect(await getItem(id)).toMatchObject({ status: "rejected" });
    expect(await listNotifications()).toEqual([
      expect.objectContaining({ recipient: UPLOADER }),
    ]);
  });

  it("files an approval with the reviewer's corrections", async () => {
    const id = await receiveScan();

    const { error } = await afterReview(
      id,
      reviewed(id, "approved", { total: 1250 }),
    ).execute();

    expect(error).toBeUndefined();
    const [request] = await listRequests();
    expect(request.details).toContain("Total: 1250 USD");
    expect(request.details).toContain("Checked by a reviewer: Due date, Total");
    expect(request.details).not.toContain("Fields to check");
    const [document] = await listDocuments(request.id);
    expect(document.record).toEqual({ ...INVOICE, total: 1250 });
    expect(await query("SELECT changes FROM documents")).toEqual([
      { changes: UNSURE.changes },
    ]);
    expect(await getItem(id)).toMatchObject({
      status: "stored",
      requestId: request.id,
      record: { ...INVOICE, total: 1250 },
    });
  });

  it.each([
    [
      "rejects",
      "rejected",
      "Your invoice was not filed: a reviewer rejected it.",
    ],
    [
      "expires",
      "expired",
      "Your invoice was not filed: no one reviewed it within 3 days.",
    ],
  ] as const)("%s without filing a request", async (_, status, message) => {
    const id = await receiveScan();
    const answer = status === "rejected" ? reviewed(id, "rejected") : null;

    const { error } = await afterReview(id, answer).execute();

    expect(error).toBeUndefined();
    expect(await listRequests()).toEqual([]);
    expect(await getItem(id)).toMatchObject({ status, requestId: null });
    expect(await fileOf(id)).toBeUndefined();
    expect(await listNotifications()).toContainEqual(
      expect.objectContaining({ recipient: UPLOADER, message }),
    );
  });

  it("ends at once when a correction doesn't fit the schema", async () => {
    const id = await receiveScan();

    const { error } = await afterReview(
      id,
      reviewed(id, "approved", { colour: "red" }),
    ).execute();

    expect(error).toMatchObject({ name: "NonRetriableError" });
    expect(await listRequests()).toEqual([]);
  });

  it("ends at once when the document is gone", async () => {
    const engine = new InngestTestEngine({
      function: documentApproval,
      events: received(UNKNOWN_ID),
    });

    const { error } = await engine.execute();

    expect(error).toMatchObject({ name: "NonRetriableError" });
    expect(taskModel).not.toHaveBeenCalled();
  });

  it("classifies and extracts on the model and saves what it found", async () => {
    const id = await receiveScan();
    const kindModel = scriptedModel(
      ...Array(4).fill({ text: JSON.stringify({ kind: "invoice" }) }),
    );
    const recordModel = scriptedModel(
      ...Array(4).fill({
        text: JSON.stringify({
          data: INVOICE,
          confidence: Object.entries(DOUBTFUL).map(([field, score]) => ({
            field,
            score,
          })),
        }),
      }),
    );
    // The engine may run a step more than once, so the reply follows the
    // request: only classification asks for a `kind`.
    const answer = (options: Parameters<typeof kindModel.doGenerate>[0]) =>
      JSON.stringify(options.responseFormat).includes('"kind"')
        ? kindModel.doGenerate(options)
        : recordModel.doGenerate(options);
    vi.mocked(taskModel).mockReturnValue(
      scriptedModel(...Array(8).fill(answer)),
    );
    const engine = new InngestTestEngine({
      function: documentApproval,
      events: received(id),
    });

    const { result } = await engine.executeStep("extract");

    expect(result).toEqual({ ...UNSURE, changes: [] });
    expect(await getItem(id)).toMatchObject({
      status: "extracted",
      kind: "invoice",
      record: INVOICE,
      confidence: DOUBTFUL,
      review: ["dueDate", "total"],
    });
  });

  it("makes a large invoice wait for a review, however sure the model is", async () => {
    const id = await receiveScan();
    vi.mocked(taskModel).mockReturnValue(
      scriptedModel(
        ...Array(4).fill({
          text: JSON.stringify({
            data: { ...INVOICE, total: 5000.01 },
            confidence: Object.entries(SURE).map(([field, score]) => ({
              field,
              score,
            })),
          }),
        }),
      ),
    );
    const engine = new InngestTestEngine({
      function: documentApproval,
      events: received(id),
      steps: [{ id: "classify", handler: () => "invoice" }],
    });

    const { result } = await engine.executeStep("extract");
    await engine.executeStep("ask-for-review");

    expect(await getItem(id)).toMatchObject({ status: "awaiting_review" });

    expect(result).toMatchObject({
      review: ["total"],
      changes: [
        { rule: "large-invoice", field: "review", from: [], to: ["total"] },
      ],
    });
  });

  it("marks the document Failed with its error once the retries are spent", async () => {
    const id = await receiveScan();
    const onFailure = documentApproval.opts.onFailure as unknown as (args: {
      event: { data: { event: { data: { id: string } } } };
      error: Error;
    }) => Promise<void>;

    await onFailure({
      event: { data: { event: { data: { id } } } },
      error: new Error("The model is down"),
    });

    expect(await getItem(id)).toMatchObject({
      status: "failed",
      error: "The model is down",
    });
    expect(await fileOf(id)).toBeUndefined();
  });
});
