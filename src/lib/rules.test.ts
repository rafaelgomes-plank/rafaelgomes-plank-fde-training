import { describe, expect, it } from "vitest";

import file from "@/../content/rules.json";
import {
  applyRules,
  checkDocument,
  normalizePhone,
  rulesSchema,
} from "@/lib/rules";

describe("rulesSchema", () => {
  it("refuses a repeated id and a team that doesn't exist", () => {
    expect(() => rulesSchema.parse([file[0], file[0]])).toThrow("same id");
    expect(() => rulesSchema.parse([{ ...file[2], team: "legal" }])).toThrow();
  });
});

describe("normalizePhone", () => {
  it.each([
    ["(415) 555-0132", "+14155550132"],
    ["1-415-555-0132", "+14155550132"],
    ["+44 (0)20 7946 0958", "+442079460958"],
    ["020 7946 0958", "020 7946 0958"],
    ["+1 415 555 0132 ext. 5", "+1 415 555 0132 ext. 5"],
    ["+123456", "+123456"],
  ])("turns %s into %s", (phone, expected) => {
    expect(normalizePhone(phone)).toBe(expected);
  });
});

describe("the company rule", () => {
  const companyOf = (email: string, company: string | null = null) =>
    applyRules("contact", { company, email, phone: null }).company;

  it.each([
    ["sales@mail.north-wind.co.uk", "North Wind"],
    ["dana@acme.example", "Acme"],
    ["dana@acme.or.jp", "Acme"],
    ["dana@gmail.com", null],
    ["dana@yahoo.co.uk", null],
  ])("reads %s as %s", (email, company) => {
    expect(companyOf(email)).toBe(company);
  });

  it("keeps a company that is already known", () => {
    expect(companyOf("dana@acme.example", "Northwind")).toBe("Northwind");
  });
});

describe("the team rules", () => {
  const teamOf = (title: string, team: string | null = null) =>
    applyRules("ticket", { title, team }).team;

  it.each([
    ["Customer disputes an INVOICE", "finance"],
    ["Order a laptop", "support"],
    ["Laptop won't start", "operations"],
    ["Reordering the shelves", null],
  ])("sends %s to %s", (title, team) => {
    expect(teamOf(title)).toBe(team);
  });

  it("leaves a ticket's own team alone", () => {
    expect(teamOf("Pay the invoice", "support")).toBe("support");
  });
});

describe("checkDocument", () => {
  it.each([
    [5000, "USD", []],
    [5000.01, "USD", ["total"]],
    [90_000, "INR", []],
    [null, "USD", []],
  ])("checks an invoice of %s %s: %j", (total, currency, review) => {
    expect(checkDocument("invoice", { total, currency }, []).review).toEqual(
      review,
    );
  });

  it("adds no second entry when the total is already doubtful", () => {
    const invoice = { total: 9000, currency: "USD" };

    expect(checkDocument("invoice", invoice, ["total"])).toEqual({
      review: ["total"],
      changes: [],
    });
  });

  it("leaves other documents alone", () => {
    expect(checkDocument("email", { total: 9000 }, ["sender"])).toEqual({
      review: ["sender"],
      changes: [],
    });
  });
});
