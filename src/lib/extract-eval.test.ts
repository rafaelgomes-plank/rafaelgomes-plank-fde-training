import { readdir } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { schemas } from "@/lib/document-model";
import {
  EVAL_DIR,
  matches,
  readLabels,
  row,
  score,
  totalLine,
} from "@/lib/extract-eval";

describe("matches", () => {
  it("finds a string inside the extracted one, ignoring case and spacing", () => {
    expect(matches("Harbour & Finch", "harbour &finch Ltd")).toBe(true);
    expect(matches("Harbour & Finch", "Harbour and Finch")).toBe(false);
    expect(matches("Acme", null)).toBe(false);
  });

  it("wants every expected item in a list", () => {
    expect(matches(["a", "b"], ["B", "c", "A"])).toBe(true);
    expect(matches(["a", "b"], ["a"])).toBe(false);
    expect(matches(["a"], "a")).toBe(false);
  });

  it("wants every expected field in a record", () => {
    const expected = { min: 21, currency: "USD" };
    expect(matches(expected, { min: 21, max: 24, currency: "usd" })).toBe(true);
    expect(matches(expected, { min: 20, currency: "USD" })).toBe(false);
    expect(matches(expected, null)).toBe(false);
  });

  it("wants a number equal", () => {
    expect(matches(99.2, 99.2)).toBe(true);
    expect(matches(99.2, "99.2")).toBe(false);
  });
});

describe("score", () => {
  it("splits the expected fields into right and wrong", () => {
    const expected = { vendor: "Acme", total: 10, dueDate: "2026-12-03" };
    const data = { vendor: "ACME Ltd", total: 11, dueDate: "2026-12-03" };

    expect(score(expected, data)).toEqual({
      right: ["vendor", "dueDate"],
      wrong: ["total"],
    });
  });
});

describe("a row", () => {
  it("shows the document, kind, right/scored, wrong fields, attempts and fields to check", () => {
    expect(
      row({
        document: "a.html",
        kind: "invoice",
        scored: 8,
        right: 7,
        wrong: ["dueDate"],
        attempts: 1,
        review: ["tax", "total"],
      }),
    ).toBe("| a.html | invoice | 7/8 | dueDate | 1 | tax, total |");
  });

  it("shows a failure and keeps the table's pipes", () => {
    expect(
      row({
        document: "b.html",
        kind: "email",
        scored: 4,
        right: 0,
        wrong: [],
        review: [],
        error: "a|b\nc",
      }),
    ).toBe("| b.html | email | 0/4 | failed: a\\|b c | – | – |");
  });

  it("adds up in the total", () => {
    const base = { document: "", kind: "", wrong: [], review: [] };
    const rows = [
      { ...base, scored: 8, right: 7 },
      { ...base, scored: 4, right: 0 },
    ];

    expect(totalLine(rows)).toBe("**Total: 7 of 12 fields right**");
  });
});

describe("the labelled documents", () => {
  it("are 18, each labelled with fields of its kind's schema", async () => {
    const labels = await readLabels();
    const files = (await readdir(EVAL_DIR)).filter(
      (f) => f !== "expected.json",
    );

    expect(Object.keys(labels).sort()).toEqual(files.sort());
    const kinds = Object.values(labels).map(({ kind }) => kind);
    const count = (kind: string) => kinds.filter((k) => k === kind).length;
    expect([
      count("invoice"),
      count("email"),
      count("job"),
      count("letter"),
    ]).toEqual([5, 5, 5, 3]);
    for (const { kind, expected } of Object.values(labels)) {
      const fields = Object.keys(schemas[kind as keyof typeof schemas].shape);
      for (const field of Object.keys(expected)) {
        expect(fields).toContain(field);
      }
    }
  });
});
