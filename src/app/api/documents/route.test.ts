import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/documents/route";
import {
  DocumentsResponseSchema,
  ErrorResponseSchema,
} from "@/app/api/documents/types";
import { track } from "@/lib/analytics";
import { ChatUnavailableError } from "@/lib/models";
import { scriptedModel } from "@/lib/chat-test-utils";
import { TOO_LARGE, WRONG_TYPE } from "@/lib/document-limits";
import { listDocuments } from "@/lib/documents";
import { REQUEST_STORE_FULL_MESSAGE } from "@/lib/request-errors";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import { listRequests, MAX_STORED_REQUESTS } from "@/lib/requests";
import { taskModel } from "@/lib/routing";
import {
  addFillerRequests,
  clearRateLimits,
  clearRequests,
} from "@/lib/test-db";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/routing")>()),
  taskModel: vi.fn(),
}));

const EMAIL_TEXT = `From: Dana Ruiz <dana@example.com>
Subject: Damaged delivery on order 4471

The monitor arrived cracked. I need a replacement this week.`;

const COMPLAINT = {
  sender: "Dana Ruiz <dana@example.com>",
  recipients: null,
  subject: "Damaged delivery on order 4471",
  intent: "complaint",
  actionItems: ["Send a replacement monitor"],
  urgency: "medium",
};

const SCORES = {
  sender: 0.95,
  recipients: 0.6,
  subject: 0.99,
  intent: 0.9,
  actionItems: 0.85,
  urgency: 0.8,
};

function complaintModel() {
  return scriptedModel(
    { text: JSON.stringify({ kind: "email" }) },
    {
      text: JSON.stringify({
        data: COMPLAINT,
        confidence: Object.entries(SCORES).map(([field, score]) => ({
          field,
          score,
        })),
      }),
    },
  );
}

function postJson(body: string, headers?: Record<string, string>) {
  return POST(
    new Request("http://localhost/api/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body,
    }),
  );
}

function postFile(file: File | string) {
  const form = new FormData();
  form.set("document", file);
  return POST(
    new Request("http://localhost/api/documents", {
      method: "POST",
      body: form,
    }),
  );
}

async function expectInvalid(response: Response, path: string) {
  expect(response.status).toBe(422);
  const body = ErrorResponseSchema.parse(await response.json());
  expect(body.issues?.map((issue) => issue.path)).toContain(path);
  return body;
}

async function expectNothingStored() {
  expect(await listRequests()).toEqual([]);
  expect(track).not.toHaveBeenCalled();
}

// Uses up an address's calls with bodies that never reach the model.
async function reachLimit(headers?: Record<string, string>) {
  for (let call = 0; call < 20; call++) {
    expect((await postJson("{not json", headers)).status).toBe(400);
  }
}

beforeEach(async () => {
  await clearRateLimits();
  await clearRequests();
  vi.mocked(track).mockReset();
  vi.mocked(taskModel).mockReset().mockReturnValue(complaintModel());
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.mocked(console.error).mockRestore();
});

describe("POST /api/documents", () => {
  it("returns 201 with a support request at the email's urgency, and stores its document", async () => {
    const response = await postJson(JSON.stringify({ text: EMAIL_TEXT }));

    expect(response.status).toBe(201);
    const { request, document } = DocumentsResponseSchema.parse(
      await response.json(),
    );
    expect(request).toMatchObject({
      title: "Damaged delivery on order 4471",
      team: RequestTeam.Support,
      priority: RequestPriority.Normal,
    });
    expect(document).toMatchObject({
      name: "Pasted text",
      kind: "email",
      record: COMPLAINT,
      confidence: SCORES,
      review: ["recipients"],
    });
    expect(await listDocuments(request.id)).toEqual([document]);
    expect(track).toHaveBeenCalledExactlyOnceWith("document_filed", {
      requestId: request.id,
      kind: "email",
      fieldsToReview: 1,
    });
  });

  it("returns 201 for a file sent as multipart form data", async () => {
    const file = new File([new Uint8Array([1, 2])], "scan.png", {
      type: "image/png",
    });

    const response = await postFile(file);

    expect(response.status).toBe(201);
    const { document } = DocumentsResponseSchema.parse(await response.json());
    expect(document.name).toBe("scan.png");
  });

  it("returns 400 when the body isn't valid JSON", async () => {
    const response = await postJson("{not json");

    expect(response.status).toBe(400);
    ErrorResponseSchema.parse(await response.json());
    await expectNothingStored();
  });

  it("returns 400 when the body isn't an object", async () => {
    expect((await postJson("[]")).status).toBe(400);
  });

  it.each([
    ["neither text, a url nor a file", {}, ""],
    ["both text and a url", { text: "x", url: "https://example.com" }, ""],
    ["empty text", { text: "   " }, "text"],
    ["a url that isn't http or https", { url: "ftp://example.com/a" }, "url"],
  ])("returns 422 with issues for %s", async (_, body, path) => {
    const response = await postJson(JSON.stringify(body));

    await expectInvalid(response, path);
    await expectNothingStored();
  });

  it("returns 422 for a URL to a private address, before calling the model, without saying why", async () => {
    const response = await postJson(
      JSON.stringify({ url: "http://127.0.0.1/invoice.html" }),
    );

    const body = await expectInvalid(response, "url");
    expect(body.issues).toEqual([
      { path: "url", message: "That address can't be read." },
    ]);
    await expectNothingStored();
  });

  it("returns 422 for a JSON body over 4.5 MB", async () => {
    const response = await postJson(
      JSON.stringify({ text: "a".repeat(4_500_001) }),
    );

    const body = await expectInvalid(response, "");
    expect(body.issues?.[0].message).toBe(TOO_LARGE);
    await expectNothingStored();
  });

  it("returns 422 for a chunked upload without a length once it passes the limit", async () => {
    const form = new FormData();
    form.set(
      "document",
      new File([new Uint8Array(4_700_000)], "scan.png", { type: "image/png" }),
    );
    const encoded = new Response(form);
    const response = await POST(
      new Request("http://localhost/api/documents", {
        method: "POST",
        headers: {
          "content-type": encoded.headers.get("content-type") ?? "",
        },
        body: encoded.body,
        duplex: "half",
      } as RequestInit),
    );

    const body = await expectInvalid(response, "document");
    expect(body.issues?.[0].message).toBe(TOO_LARGE);
  });

  it("returns 422 for a file of the wrong media type", async () => {
    const response = await postFile(
      new File(["hello"], "notes.txt", { type: "text/plain" }),
    );

    const body = await expectInvalid(response, "document");
    expect(body.issues?.[0].message).toBe(WRONG_TYPE);
    await expectNothingStored();
  });

  it("returns 422 for a file over 4.5 MB", async () => {
    const response = await postFile(
      new File([new Uint8Array(4_500_001)], "scan.png", { type: "image/png" }),
    );

    const body = await expectInvalid(response, "document");
    expect(body.issues?.[0].message).toBe(TOO_LARGE);
  });

  it("returns 422 for a form without a file under document", async () => {
    await expectInvalid(await postFile("just text"), "document");
  });

  it("returns 502 and stores nothing when the model's answer can't be used", async () => {
    vi.mocked(taskModel).mockReturnValue(
      scriptedModel({ text: JSON.stringify({ kind: "memo" }) }),
    );

    const response = await postJson(JSON.stringify({ text: EMAIL_TEXT }));

    expect(response.status).toBe(502);
    ErrorResponseSchema.parse(await response.json());
    await expectNothingStored();
  });

  it("returns 503 without a model that reads files", async () => {
    vi.mocked(taskModel).mockImplementation(() => {
      throw new ChatUnavailableError("no key");
    });

    const response = await postJson(JSON.stringify({ text: EMAIL_TEXT }));

    expect(response.status).toBe(503);
    ErrorResponseSchema.parse(await response.json());
  });

  it("returns 503 when the request store is full", async () => {
    await addFillerRequests(MAX_STORED_REQUESTS);

    const response = await postJson(JSON.stringify({ text: EMAIL_TEXT }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: REQUEST_STORE_FULL_MESSAGE,
    });
  });

  it("returns 429 past 20 calls from one address, without calling the model", async () => {
    await reachLimit({ "x-forwarded-for": "203.0.113.1, 10.0.0.1" });

    const response = await postJson(JSON.stringify({ text: EMAIL_TEXT }), {
      "x-forwarded-for": "203.0.113.1, 10.0.0.2",
    });

    expect(response.status).toBe(429);
    ErrorResponseSchema.parse(await response.json());
    expect(taskModel).not.toHaveBeenCalled();
    await expectNothingStored();
  });

  it("lets another address upload once one is past the limit", async () => {
    await reachLimit({ "x-forwarded-for": "203.0.113.1" });

    const response = await postJson(JSON.stringify({ text: EMAIL_TEXT }), {
      "x-forwarded-for": "203.0.113.2",
    });

    expect(response.status).toBe(201);
  });

  it("counts callers without an address together", async () => {
    await reachLimit();

    expect((await postJson("{not json")).status).toBe(429);
  });
});
