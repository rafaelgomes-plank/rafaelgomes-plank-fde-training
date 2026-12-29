import { describe, expect, it } from "vitest";

import { clip, fieldLabel, formatValue } from "@/lib/document-format";
import {
  CUT_NOTE,
  MAX_DETAILS,
  MAX_TITLE,
  type ReadDocument,
  readDocumentSchema,
  toRequest,
} from "@/lib/document-request";
import { newWorkRequestSchema, RequestPriority } from "@/lib/request-model";

const INVOICE: Extract<ReadDocument, { kind: "invoice" }> = {
  kind: "invoice",
  record: {
    vendor: "Northwind Office Supply",
    vendorEmail: null,
    vendorPhone: null,
    number: "INV-2026-0412",
    issueDate: "2026-11-03",
    dueDate: "2026-12-03",
    currency: "USD",
    lineItems: [
      {
        description: "Ergonomic office chair",
        quantity: 4,
        unitPrice: 220,
        amount: 880,
      },
    ],
    subtotal: 880,
    tax: 70.4,
    total: 950.4,
    paymentTerms: "Net 30",
  },
  review: ["tax"],
  cut: false,
};

const COMPLAINT: ReadDocument = {
  kind: "email",
  record: {
    sender: "Dana Ruiz <dana@example.com>",
    recipients: ["support@brightwater.example"],
    subject: "Damaged delivery on order 4471",
    intent: "complaint",
    actionItems: ["Replace the broken monitor", "Refund the shipping fee"],
    urgency: "high",
  },
  review: [],
  cut: false,
};

const LETTER: ReadDocument = {
  kind: "letter",
  record: {
    sender: "Harbor Properties",
    recipient: "Brightwater Logistics",
    date: "2026-11-20",
    subject: "Rent increase from January",
    summary: "The landlord raises the warehouse rent by 4% from January.",
    fields: null,
    requests: ["Sign and return the amended lease by December 15"],
  },
  review: ["date"],
  cut: false,
};

describe("readDocumentSchema", () => {
  it("still reads an invoice extracted without the vendor's email and phone", () => {
    const { vendorEmail, vendorPhone, ...record } = INVOICE.record;

    expect(readDocumentSchema.parse({ ...INVOICE, record })).toEqual({
      ...INVOICE,
      record: { ...record, vendorEmail, vendorPhone },
    });
  });
});

describe("toRequest", () => {
  it("sends an invoice to finance at normal priority, with its total and due date first", () => {
    const request = toRequest(INVOICE);

    expect(request).toMatchObject({
      title: "Invoice INV-2026-0412 from Northwind Office Supply",
      team: "finance",
      priority: RequestPriority.Normal,
    });
    expect(request.details).toBe(
      [
        "Total: 950.4 USD. Due: 2026-12-03.",
        "",
        "Vendor: Northwind Office Supply",
        "Vendor email: Not stated",
        "Vendor phone: Not stated",
        "Number: INV-2026-0412",
        "Issue date: 2026-11-03",
        "Currency: USD",
        "Line items: Description: Ergonomic office chair, Quantity: 4, Unit price: 220, Amount: 880",
        "Subtotal: 880",
        "Tax: 70.4",
        "Payment terms: Net 30",
        "",
        "Fields to check: Tax",
      ].join("\n"),
    );
  });

  it("sends a complaint email to support, with its urgency as the priority and its action items first", () => {
    const request = toRequest(COMPLAINT);

    expect(request).toMatchObject({
      title: "Damaged delivery on order 4471",
      team: "support",
      priority: RequestPriority.High,
    });
    expect(request.details).toMatch(
      /^Action items:\n- Replace the broken monitor\n- Refund the shipping fee\n\nSender: Dana Ruiz/,
    );
    expect(request.details).not.toContain("Fields to check");
  });

  it.each([
    ["complaint", "support"],
    ["question", "support"],
    ["request", "operations"],
    ["information", "operations"],
  ] as const)("sends an email whose intent is %s to %s", (intent, team) => {
    const email = { ...COMPLAINT, record: { ...COMPLAINT.record, intent } };
    expect(toRequest(email as ReadDocument).team).toBe(team);
  });

  it.each([
    ["low", RequestPriority.Low],
    ["medium", RequestPriority.Normal],
    ["high", RequestPriority.High],
  ] as const)("maps an email's %s urgency to %s", (urgency, priority) => {
    const email = { ...COMPLAINT, record: { ...COMPLAINT.record, urgency } };
    expect(toRequest(email as ReadDocument).priority).toBe(priority);
  });

  it("sends a letter to operations, with its summary and requests first", () => {
    const request = toRequest(LETTER);

    expect(request).toMatchObject({
      title: "Rent increase from January",
      team: "operations",
      priority: RequestPriority.Normal,
    });
    expect(request.details).toMatch(
      /^The landlord raises the warehouse rent by 4% from January\.\n\nIt requests:\n- Sign and return the amended lease by December 15\n\nSender: Harbor Properties/,
    );
    expect(request.details).toContain("Fields: Not stated");
    expect(request.details).toMatch(/Fields to check: Date$/);
  });

  it("titles a job posting by its title and company, with its location first", () => {
    const request = toRequest({
      kind: "job",
      record: {
        title: "Warehouse associate",
        company: "Brightwater Logistics",
        location: "Rotterdam",
        salary: { min: 16, max: 19, currency: "EUR", period: "hour" },
        requirements: ["Forklift licence"],
        responsibilities: null,
        workplace: "onsite",
      },
      review: [],
      cut: false,
    });

    expect(request).toMatchObject({
      title: "Job posting: Warehouse associate at Brightwater Logistics",
      team: "operations",
      priority: RequestPriority.Normal,
    });
    expect(request.details).toMatch(
      /^Location: Rotterdam\. Workplace: onsite\.\n\nTitle: Warehouse associate/,
    );
    expect(request.details).toContain(
      "Salary: Min: 16, Max: 19, Currency: EUR, Period: hour",
    );
  });

  it("leaves NUL characters out of the title and details, which Postgres refuses", () => {
    const email = {
      ...COMPLAINT,
      record: {
        ...COMPLAINT.record,
        subject: "Broken\0 laptop",
        actionItems: ["Fix\0 it"],
      },
    };

    const request = toRequest(email as ReadDocument);

    expect(request.title).toBe("Broken laptop");
    expect(request.details).not.toContain("\0");
    expect(request.details).toContain("- Fix it");
  });

  it("falls back to the kind's name when the record has no usable title", () => {
    const email = {
      ...COMPLAINT,
      record: { ...COMPLAINT.record, subject: "Hi", sender: null },
    };
    const invoice = {
      ...INVOICE,
      record: { ...INVOICE.record, number: null, vendor: null },
    };

    expect(toRequest(email as ReadDocument).title).toBe("Email");
    expect(toRequest(invoice as ReadDocument).title).toBe("Invoice");
  });

  it("cuts a long title at 120 characters and long details at 5,000, ending in …", () => {
    const email = {
      ...COMPLAINT,
      record: {
        ...COMPLAINT.record,
        subject: "Damaged ".repeat(40),
        actionItems: Array.from({ length: 400 }, (_, i) => `Check box ${i}`),
      },
    };

    const request = toRequest(email as ReadDocument);

    expect(request.title).toHaveLength(MAX_TITLE);
    expect(request.title.endsWith("…")).toBe(true);
    expect(request.details).toHaveLength(MAX_DETAILS);
    expect(request.details.endsWith("…")).toBe(true);
    expect(newWorkRequestSchema.safeParse(request).success).toBe(true);
  });

  it("keeps the fields to check when long details are cut", () => {
    const long = {
      ...LETTER,
      record: { ...LETTER.record, summary: "x".repeat(6000) },
    };

    const request = toRequest(long as ReadDocument);

    expect(request.details).toHaveLength(MAX_DETAILS);
    expect(request.details.endsWith("…\n\nFields to check: Date")).toBe(true);
  });

  it("ends the details with a note when the document's text was cut, even past 5,000 characters", () => {
    const long = {
      ...LETTER,
      record: { ...LETTER.record, summary: "x".repeat(6000) },
    };

    const request = toRequest({ ...long, cut: true } as ReadDocument);

    expect(request.details).toHaveLength(MAX_DETAILS);
    expect(
      request.details.endsWith(`…\n\nFields to check: Date\n\n${CUT_NOTE}`),
    ).toBe(true);
    expect(CUT_NOTE).toBe(
      "The document was cut at 20,000 characters, so fields past that point may be missing.",
    );
  });
});

describe("document formatting", () => {
  it("labels a field in words", () => {
    expect(fieldLabel("dueDate")).toBe("Due date");
    expect(fieldLabel("vendor")).toBe("Vendor");
  });

  it("writes any value on one line", () => {
    expect(formatValue(null)).toBe("Not stated");
    expect(formatValue([])).toBe("None");
    expect(formatValue(["a", "b"])).toBe("a; b");
    expect(formatValue({ name: "Badge", value: "V-12" })).toBe("Badge: V-12");
    expect(formatValue({ min: 1, max: null })).toBe("Min: 1");
  });

  it("never cuts a character in half", () => {
    expect(clip("ab😀cd", 4)).toBe("ab…");
    expect(clip("abc", 3)).toBe("abc");
  });
});
