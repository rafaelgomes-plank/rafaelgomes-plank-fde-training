import { PDFDocument } from "@cantoo/pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { track } from "@/lib/analytics";
import { ChatUnavailableError } from "@/lib/models";
import { scriptedModel } from "@/lib/chat-test-utils";
import { query } from "@/lib/db";
import {
  DocumentInputError,
  DocumentReadError,
  fileFromUpload,
  ingest,
  PASTED_TEXT,
} from "@/lib/document-intake";
import {
  DOCUMENT_READ_FAILED,
  NO_DOCUMENT_MODEL,
  TOO_LARGE,
  WRONG_TYPE,
} from "@/lib/document-limits";
import { listDocuments } from "@/lib/documents";
import { REQUEST_STORE_FULL_MESSAGE } from "@/lib/request-errors";
import { RequestPriority } from "@/lib/request-model";
import { listRequests, MAX_STORED_REQUESTS } from "@/lib/requests";
import { taskModel } from "@/lib/routing";
import { addFillerRequests, clearRequests } from "@/lib/test-db";
import { checkPublic, fetchPage } from "@/lib/web";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/routing")>()),
  taskModel: vi.fn(),
}));
vi.mock("@/lib/web", async (importOriginal) => {
  const web = await importOriginal<typeof import("@/lib/web")>();
  return {
    ...web,
    checkPublic: vi.fn(web.checkPublic),
    fetchPage: vi.fn(web.fetchPage),
  };
});

const EMAIL_TEXT = `From: Dana Ruiz <dana@example.com>
To: support@brightwater.example
Subject: Damaged delivery on order 4471

The monitor arrived with a cracked screen. Please replace it today.`;

const COMPLAINT = {
  sender: "Dana Ruiz <dana@example.com>",
  recipients: ["support@brightwater.example"],
  subject: "Damaged delivery on order 4471",
  intent: "complaint",
  actionItems: ["Replace the cracked monitor"],
  urgency: "high",
};

const SCORES = {
  sender: 0.95,
  recipients: 0.5,
  subject: 0.99,
  intent: 0.9,
  actionItems: 0.85,
  urgency: 0.8,
};

function record(data: object, scores: Record<string, number>) {
  return JSON.stringify({
    data,
    confidence: Object.entries(scores).map(([field, score]) => ({
      field,
      score,
    })),
  });
}

const kind = (name: string) => ({ text: JSON.stringify({ kind: name }) });

function complaintModel() {
  return scriptedModel(kind("email"), { text: record(COMPLAINT, SCORES) });
}

async function expectNothingStored() {
  expect(await listRequests()).toEqual([]);
  expect(track).not.toHaveBeenCalled();
}

beforeEach(async () => {
  await clearRequests();
  vi.mocked(track).mockReset();
  vi.mocked(taskModel).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("ingest", () => {
  it("classifies, extracts with that kind's schema and stores the request with its document", async () => {
    const model = complaintModel();

    const { request, document } = await ingest({ text: EMAIL_TEXT }, model);

    const classified = JSON.stringify(model.doGenerateCalls[0].prompt);
    expect(classified).toContain("untrusted_web_content");
    expect(classified).toContain("Damaged delivery on order 4471");
    expect(request).toMatchObject({
      title: "Damaged delivery on order 4471",
      team: "support",
      priority: RequestPriority.High,
    });
    expect(request.details).toContain("Fields to check: Recipients");
    expect(document).toEqual({
      id: expect.any(String),
      requestId: request.id,
      name: PASTED_TEXT,
      kind: "email",
      record: COMPLAINT,
      confidence: SCORES,
      review: ["recipients"],
      createdAt: request.createdAt,
    });
    expect(await listRequests()).toEqual([request]);
    expect(await listDocuments(request.id)).toEqual([document]);
    expect(track).toHaveBeenCalledExactlyOnceWith("document_filed", {
      requestId: request.id,
      kind: "email",
      fieldsToReview: 1,
    });
  });

  it("files a large invoice at once, marked for a check", async () => {
    const invoice = {
      vendor: "Acme",
      vendorEmail: null,
      vendorPhone: null,
      number: "7",
      issueDate: null,
      dueDate: null,
      currency: "USD",
      lineItems: null,
      subtotal: null,
      tax: null,
      total: 9000,
      paymentTerms: null,
    };
    const sure = Object.fromEntries(
      Object.keys(invoice).map((field) => [field, 0.9]),
    );

    const { document } = await ingest(
      { text: "Invoice 7" },
      scriptedModel(kind("invoice"), { text: record(invoice, sure) }),
    );

    expect(document.review).toEqual(["total"]);
    expect(await query("SELECT changes FROM documents")).toEqual([
      {
        changes: [
          { rule: "large-invoice", field: "review", from: [], to: ["total"] },
        ],
      },
    ]);
  });

  it("stores nothing when extraction fails", async () => {
    const model = scriptedModel(
      kind("email"),
      { text: "not json" },
      { text: "still not json" },
      { text: "{}" },
    );

    await expect(ingest({ text: EMAIL_TEXT }, model)).rejects.toThrow(
      DocumentReadError,
    );
    await expectNothingStored();
  });

  it("stores nothing when classification fails", async () => {
    const model = scriptedModel({ text: JSON.stringify({ kind: "memo" }) });

    await expect(ingest({ text: EMAIL_TEXT }, model)).rejects.toThrow(
      DocumentReadError,
    );
    await expectNothingStored();
  });

  it("refuses a private URL before calling the model", async () => {
    const model = scriptedModel();

    const error = await ingest(
      { url: "http://127.0.0.1/invoice" },
      model,
    ).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(DocumentInputError);
    expect(error).toMatchObject({ field: "url" });
    await expectNothingStored();
  });

  it("refuses text with nothing in it", async () => {
    await expect(ingest({ text: "  \n " }, scriptedModel())).rejects.toThrow(
      DocumentInputError,
    );
  });

  it("names a file document by its file name, cut at 200 characters", async () => {
    const name = `${"a".repeat(250)}.png`;

    const { document } = await ingest(
      { file: { data: new Uint8Array([1]), mediaType: "image/png", name } },
      complaintModel(),
    );

    expect(document.name).toBe("a".repeat(200));
  });

  it("names a URL document without credentials, query or fragment", async () => {
    const url = "https://user:pass@example.com/mail/1?token=secret#part";
    vi.mocked(checkPublic).mockResolvedValueOnce(new URL(url));
    vi.mocked(fetchPage).mockResolvedValueOnce({
      url,
      html: EMAIL_TEXT,
      type: "text/plain",
      cut: false,
    });

    const { document } = await ingest({ url }, complaintModel());

    expect(document.name).toBe("https://example.com/mail/1");
  });

  it("gives up before 120 seconds when the model never answers", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const model = scriptedModel(() => new Promise<never>(() => {}));
      let error: unknown;
      void ingest({ text: EMAIL_TEXT }, model).catch((thrown: unknown) => {
        error = thrown;
      });

      await vi.advanceTimersByTimeAsync(119_999);

      expect(error).toBeInstanceOf(DocumentReadError);
      expect(model.doGenerateCalls[0].abortSignal?.aborted).toBe(true);
      await expectNothingStored();
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves neither row when the request store is full", async () => {
    await addFillerRequests(MAX_STORED_REQUESTS);

    await expect(
      ingest({ text: EMAIL_TEXT }, complaintModel()),
    ).rejects.toThrow("The request store is full");
    expect(track).not.toHaveBeenCalled();
  });

  it("still files the document when tracking fails", async () => {
    vi.mocked(track).mockRejectedValueOnce(new Error("down"));

    const { request } = await ingest({ text: EMAIL_TEXT }, complaintModel());

    expect(await listDocuments(request.id)).toHaveLength(1);
  });
});

async function pdf(): Promise<File> {
  const document = await PDFDocument.create();
  document.addPage();
  return new File([await document.save()], "invoice.pdf", {
    type: "application/pdf",
  });
}

describe("fileFromUpload", () => {
  it("files a PDF and returns the new request's id", async () => {
    vi.mocked(taskModel).mockReturnValue(complaintModel());

    const result = await fileFromUpload(await pdf());

    expect(result).toEqual({ requestId: expect.any(String) });
    const [document] = await listDocuments(
      (result as { requestId: string }).requestId,
    );
    expect(document.name).toBe("invoice.pdf");
  });

  it.each([
    [
      "a wrong type",
      new File(["hi"], "notes.txt", { type: "text/plain" }),
      WRONG_TYPE,
    ],
    [
      "a file over 4.5 MB",
      new File([new Uint8Array(4_500_001)], "scan.png", { type: "image/png" }),
      TOO_LARGE,
    ],
  ])("refuses %s before reading it", async (_, file, problem) => {
    expect(await fileFromUpload(file)).toEqual({ problem });
    expect(taskModel).not.toHaveBeenCalled();
  });

  it("says documents aren't available without a model that reads files", async () => {
    vi.mocked(taskModel).mockImplementation(() => {
      throw new ChatUnavailableError("no key");
    });

    expect(await fileFromUpload(await pdf())).toEqual({
      problem: NO_DOCUMENT_MODEL,
    });
  });

  it("says the document couldn't be read when the model fails, and stores nothing", async () => {
    vi.mocked(taskModel).mockReturnValue(scriptedModel(kind("invoice")));

    expect(await fileFromUpload(await pdf())).toEqual({
      problem: DOCUMENT_READ_FAILED,
    });
    await expectNothingStored();
  });

  it("says the store is full", async () => {
    await addFillerRequests(MAX_STORED_REQUESTS);
    vi.mocked(taskModel).mockReturnValue(complaintModel());

    expect(await fileFromUpload(await pdf())).toEqual({
      problem: REQUEST_STORE_FULL_MESSAGE,
    });
  });
});
