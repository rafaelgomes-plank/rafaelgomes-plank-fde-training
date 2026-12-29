import { describe, expect, it } from "vitest";

import { RequestPriority, RequestStatus } from "@/lib/request-model";
import { fromDocument, fromIssue, fromLogin, fromRequest } from "@/lib/unified";

const ID = "0b0f8a5e-6d0c-4d0e-9a51-3f1f6a0d7c11";

describe("fromIssue", () => {
  it("maps an issue from GitHub's list and from a delivery to the same ticket", () => {
    const issue = {
      number: 7,
      title: "Lights out",
      updated_at: "2026-12-01T10:00:00Z",
    };
    const listed = {
      ...issue,
      state: "OPEN",
      assignees: ["ana"],
      labels: ["door"],
    };
    const delivered = {
      ...issue,
      body: null,
      state: "open",
      assignees: [{ login: "ana" }],
      labels: [{ name: "door" }],
      html_url: "https://github.com/acme/desk/issues/7",
    };
    const repository = { owner: "acme", repo: "desk" };
    const ticket = {
      id: "github#7",
      source: "github",
      title: "Lights out",
      body: "",
      state: "open",
      assignee: "ana",
      team: null,
      labels: ["door"],
      link: "https://github.com/acme/desk/issues/7",
      updatedAt: "2026-12-01T10:00:00Z",
    };

    expect(fromIssue(listed, repository)).toEqual({ ...ticket, raw: listed });
    expect(fromIssue(delivered, repository)).toEqual({
      ...ticket,
      raw: delivered,
    });
  });
});

describe("fromRequest", () => {
  it("keeps the team, and closes a request that is done", () => {
    const request = {
      id: ID,
      title: "New chair",
      details: "Mine broke.",
      team: "operations",
      priority: RequestPriority.Normal,
      status: RequestStatus.Done,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-02T10:00:00.000Z",
    };

    expect(fromRequest(request)).toMatchObject({
      id: `workbot#${ID}`,
      team: "operations",
      state: "closed",
      link: `/requests/${ID}`,
      raw: request,
    });
  });
});

describe("fromLogin", () => {
  it("maps a name and an object to the same contact", () => {
    const contact = { id: "github#ana", source: "github", name: "ana" };

    expect(fromLogin("ana")).toMatchObject(contact);
    expect(fromLogin({ login: "ana" })).toMatchObject(contact);
  });
});

describe("fromDocument", () => {
  const NOTHING = { name: null, company: null, email: null, phone: null };

  it.each([
    [
      "invoice",
      {
        vendor: "Acme",
        vendorEmail: "Billing@Acme.example",
        vendorPhone: "(212) 555-0100",
      },
      {
        id: "document#billing@acme.example",
        company: "Acme",
        email: "billing@acme.example",
        phone: "(212) 555-0100",
      },
    ],
    [
      "email",
      { sender: '"Dana Ruiz" <dana@acme.example>' },
      {
        id: "document#dana@acme.example",
        name: "Dana Ruiz",
        email: "dana@acme.example",
      },
    ],
    [
      "letter",
      {
        sender: "Priya Natarajan",
        fields: [
          { name: "Emergency contact phone", value: "555 0199" },
          { name: "Company", value: "Orchard Freight" },
          { name: "Phone number:", value: "555 0100" },
        ],
      },
      {
        id: `document#${ID}`,
        name: "Priya Natarajan",
        company: "Orchard Freight",
        phone: "555 0100",
      },
    ],
  ] as const)("maps the sender of an %s", (kind, record, contact) => {
    expect(fromDocument({ id: ID, kind, record })).toEqual({
      ...NOTHING,
      ...contact,
      source: "document",
      raw: { kind, ...record },
    });
  });

  it.each([
    ["Dana Ruiz [dana@acme.example]", "Dana Ruiz"],
    ["Dana O'Brien <mailto:dana@acme.example>", "Dana O'Brien"],
    ["'dana@acme.example'", null],
    ["Acme (UK) - dana@acme.example", "Acme (UK)"],
  ])("reads the address and the name in %s", (sender, name) => {
    expect(
      fromDocument({ id: ID, kind: "email", record: { sender } }),
    ).toMatchObject({ name, email: "dana@acme.example" });
  });

  it("reads an address from a form's field", () => {
    const fields = [{ name: "Email address", value: "dana@acme.example" }];

    expect(
      fromDocument({ id: ID, kind: "letter", record: { fields } }),
    ).toMatchObject({ id: "document#dana@acme.example" });
  });

  it("gives no contact for a job posting, or without a sender", () => {
    const job = { title: "Driver", company: "Acme" };

    expect(fromDocument({ id: ID, kind: "job", record: job })).toBeUndefined();
    expect(
      fromDocument({ id: ID, kind: "email", record: { sender: null } }),
    ).toBeUndefined();
  });
});
