import { describe, expect, it } from "vitest";

import {
  getPolicy,
  listPolicies,
  parsePolicy,
  parsePolicies,
  PolicyFileError,
} from "@/lib/policies";

const validSource = `---
title: Travel
summary: How to book business trips.
updated: 2026-10-21
---

## Booking

Book through the travel tool.
`;

describe("parsePolicy", () => {
  it("reads the front matter and body, with the slug from the file name", () => {
    expect(parsePolicy("remote-work.md", validSource)).toEqual({
      slug: "remote-work",
      title: "Travel",
      summary: "How to book business trips.",
      updated: "2026-10-21",
      body: "## Booking\n\nBook through the travel tool.",
    });
  });

  it("accepts a quoted updated date", () => {
    const source = validSource.replace("2026-10-21", '"2026-10-21"');

    expect(parsePolicy("travel.md", source).updated).toBe("2026-10-21");
  });

  it.each([
    ["a missing summary", validSource.replace(/^summary:.*\n/m, "")],
    ["an empty title", validSource.replace("title: Travel", 'title: "  "')],
    [
      "an updated value that isn't a date",
      validSource.replace("2026-10-21", "soon"),
    ],
    ["an impossible date", validSource.replace("2026-10-21", '"2026-13-45"')],
    ["no front matter", "## Booking\n"],
  ])("rejects %s, naming the file", (_, source) => {
    expect(() => parsePolicy("travel.md", source)).toThrow(PolicyFileError);
    expect(() => parsePolicy("travel.md", source)).toThrow("travel.md");
  });

  it.each(["js", "javascript"])(
    "refuses %s front matter instead of running it",
    (language) => {
      const source = `---${language}\n{ title: (globalThis.ran = "yes") }\n---\nBody\n`;

      expect(() => parsePolicy("travel.md", source)).toThrow(
        "JavaScript front matter is not allowed",
      );
      expect((globalThis as { ran?: string }).ran).toBeUndefined();
    },
  );

  it.each(["Travel.md", "travel policy.md", "travel.txt"])(
    "rejects the file name %s",
    (fileName) => {
      expect(() => parsePolicy(fileName, validSource)).toThrow(PolicyFileError);
    },
  );
});

describe("parsePolicies", () => {
  it("returns the Markdown files sorted by title", () => {
    const policies = parsePolicies([
      { fileName: "b.md", source: validSource.replace("Travel", "Zebra") },
      { fileName: "a.md", source: validSource.replace("Travel", "Apple") },
      { fileName: ".DS_Store", source: "" },
      { fileName: "CLAUDE.md", source: "# Policies\n" },
      { fileName: "AGENTS.md", source: "# Policies\n" },
    ]);

    expect(policies.map(({ slug, title }) => [slug, title])).toEqual([
      ["a", "Apple"],
      ["b", "Zebra"],
    ]);
  });

  it("fails on a Markdown file with an upper-case extension instead of skipping it", () => {
    expect(() =>
      parsePolicies([{ fileName: "Travel.MD", source: validSource }]),
    ).toThrow("Travel.MD");
  });

  it("fails when any file has invalid front matter", () => {
    expect(() =>
      parsePolicies([
        { fileName: "travel.md", source: validSource },
        { fileName: "broken.md", source: "---\ntitle: Broken\n---\nBody\n" },
      ]),
    ).toThrow("broken.md");
  });
});

describe("company policies", () => {
  it("has the 9 policies, sorted by title", () => {
    expect(listPolicies().map(({ title }) => title)).toEqual([
      "Code of conduct",
      "Data privacy",
      "Equipment",
      "Expenses",
      "Information security",
      "Refunds",
      "Remote work",
      "Time off",
      "Travel",
    ]);
  });

  it("finds a policy by slug and nothing for an unknown one", () => {
    expect(getPolicy("time-off")?.title).toBe("Time off");
    expect(getPolicy("unknown")).toBeUndefined();
    expect(getPolicy("../policies/travel")).toBeUndefined();
  });

  it("links only to policies that exist", () => {
    const slugs = new Set(listPolicies().map(({ slug }) => slug));
    const linked = listPolicies().flatMap(({ body }) =>
      [...body.matchAll(/\]\(\/policies\/([^)]+)\)/g)].map(([, slug]) => slug),
    );

    expect(linked.length).toBeGreaterThan(0);
    expect(linked.filter((slug) => !slugs.has(slug))).toEqual([]);
  });
});
