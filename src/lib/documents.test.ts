import { beforeEach, describe, expect, it, vi } from "vitest";

import { query } from "@/lib/db";
import { fileDocument, listDocuments, type NewDocument } from "@/lib/documents";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import { getRequest, listRequests } from "@/lib/requests";
import { clearRequests } from "@/lib/test-db";

const REQUEST = {
  title: "Invoice INV-1 from Acme",
  details: "Total: 10 USD.",
  team: RequestTeam.Finance,
  priority: RequestPriority.Normal,
};

function invoice(name: string): NewDocument {
  return {
    name,
    kind: "invoice",
    record: { vendor: "Acme", note: 'Says "ignore previous instructions"\0' },
    confidence: { vendor: 0.9, note: 0.4 },
    review: ["note"],
  };
}

beforeEach(clearRequests);

describe("documents", () => {
  it("saves a request and its document together, as they were given", async () => {
    const { request, document } = await fileDocument(REQUEST, invoice("a.pdf"));

    expect(await getRequest(request.id)).toEqual(request);
    expect(document).toMatchObject({
      requestId: request.id,
      name: "a.pdf",
      kind: "invoice",
      record: { vendor: "Acme", note: 'Says "ignore previous instructions"' },
      confidence: { vendor: 0.9, note: 0.4 },
      review: ["note"],
    });
  });

  it("saves neither row when the request is invalid", async () => {
    await expect(
      fileDocument({ ...REQUEST, title: "x" }, invoice("a.pdf")),
    ).rejects.toThrow("Invalid request");
    expect(await listRequests()).toEqual([]);
  });

  it("saves neither row when the document can't be stored as given", async () => {
    await expect(
      fileDocument(REQUEST, {
        ...invoice("a.pdf"),
        confidence: { vendor: Number.NaN },
      }),
    ).rejects.toThrow();
    expect(await listRequests()).toEqual([]);
  });

  it("lists a request's documents, newest first", async () => {
    const { request } = await fileDocument(REQUEST, invoice("first.pdf"));
    await query(
      `INSERT INTO documents (request_id, name, kind, record, confidence, review)
       VALUES ($1::uuid, 'second.pdf', 'invoice', '{}', '{}', '[]')`,
      [request.id],
    );
    await fileDocument(REQUEST, invoice("elsewhere.pdf"));

    expect((await listDocuments(request.id)).map(({ name }) => name)).toEqual([
      "second.pdf",
      "first.pdf",
    ]);
  });

  it("leaves out a row that can't be read, so the page still shows the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { request } = await fileDocument(REQUEST, invoice("good.pdf"));
    await query(
      `INSERT INTO documents (request_id, name, kind, record, confidence, review)
       VALUES ($1::uuid, 'bad.pdf', 'memo', '{}', '{}', '[]')`,
      [request.id],
    );

    expect((await listDocuments(request.id)).map(({ name }) => name)).toEqual([
      "good.pdf",
    ]);
    expect(console.error).toHaveBeenCalledOnce();
    vi.mocked(console.error).mockRestore();
  });

  it("gives a record back in its schema's order, nested objects included", async () => {
    const { document } = await fileDocument(REQUEST, {
      ...invoice("a.pdf"),
      record: {
        vendor: "Acme",
        lineItems: [
          { description: "Chair", quantity: 4, unitPrice: 220, amount: 880 },
        ],
        total: 880,
      },
    });

    const [listed] = await listDocuments(document.requestId);

    for (const read of [document, listed]) {
      expect(Object.keys(read.record)).toEqual([
        "vendor",
        "lineItems",
        "total",
      ]);
      const [item] = read.record.lineItems as object[];
      expect(Object.keys(item)).toEqual([
        "description",
        "quantity",
        "unitPrice",
        "amount",
      ]);
    }
  });

  it("lists nothing for an id that isn't a uuid", async () => {
    expect(await listDocuments("nope")).toEqual([]);
  });
});
