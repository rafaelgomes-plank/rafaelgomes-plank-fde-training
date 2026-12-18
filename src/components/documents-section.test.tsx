import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DocumentFields } from "@/components/document-fields";
import { DocumentsSection } from "@/components/documents-section";
import type { StoredDocument } from "@/lib/document-model";

const INVOICE: StoredDocument = {
  id: crypto.randomUUID(),
  requestId: crypto.randomUUID(),
  name: "northwind-invoice.pdf",
  kind: "invoice",
  // In the database's key order, not the schema's.
  record: {
    tax: 70.4,
    total: 950.4,
    vendor: "Northwind <Office> Supply",
    number: "INV-2026-0412",
    dueDate: null,
    lineItems: [
      { description: "Chair", quantity: 4, unitPrice: 220, amount: 880 },
    ],
  },
  confidence: { tax: 0.5, total: 0.95, vendor: 0.9 },
  review: ["tax", "dueDate"],
  createdAt: "2026-12-18T10:00:00.000Z",
};

describe("DocumentFields", () => {
  it("shows each field in the schema's order, with a Check badge on each field to review", () => {
    const html = renderToStaticMarkup(<DocumentFields document={INVOICE} />);

    const labels = [...html.matchAll(/<dt[^>]*>([A-Z][a-z ]+)/g)].map(
      ([, label]) => label,
    );
    expect(labels).toEqual([
      "Vendor",
      "Number",
      "Due date",
      "Line items",
      "Tax",
      "Total",
    ]);
    expect(html.match(/>Check</g)).toHaveLength(2);
    expect(html).toMatch(/Tax<span[^>]*>Check<\/span>/);
    expect(html).toMatch(/Due date<span[^>]*>Check<\/span>/);
    expect(html).not.toMatch(/Total<span/);
    expect(html).toContain("Not stated");
    expect(html).toContain(
      '<li class="wrap-anywhere">Description: Chair, Quantity: 4, Unit price: 220, Amount: 880</li>',
    );
    expect(html).toContain("Northwind &lt;Office&gt; Supply");
  });
});

describe("DocumentsSection", () => {
  it("shows its empty state", () => {
    const html = renderToStaticMarkup(<DocumentsSection documents={[]} />);

    expect(html).toContain("Documents");
    expect(html).toContain("No documents yet.");
  });

  it("shows each document's name, kind and when it was read", () => {
    const html = renderToStaticMarkup(
      <DocumentsSection documents={[INVOICE]} />,
    );

    expect(html).toContain("northwind-invoice.pdf");
    expect(html).toContain("Invoice · read");
    expect(html).toContain('dateTime="2026-12-18T10:00:00.000Z"');
    expect(html).not.toContain("No documents yet.");
  });
});
