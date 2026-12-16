import { describe, expect, it } from "vitest";

import { DocumentFileError, listDocuments } from "@/lib/knowledge";
import { getPolicy, listPolicies, toPolicy } from "@/lib/policies";

describe("toPolicy", () => {
  it("rejects a policy without a summary, naming the file", () => {
    const document = { ...listPolicies()[0], summary: undefined };

    expect(() => toPolicy(document)).toThrow(DocumentFileError);
    expect(() => toPolicy(document)).toThrow("policies/code-of-conduct.md");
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
    const linked = listDocuments().flatMap(({ body }) =>
      [...body.matchAll(/\]\(\/policies\/([^)]+)\)/g)].map(([, slug]) => slug),
    );

    expect(linked.length).toBeGreaterThan(0);
    expect(linked.filter((slug) => !slugs.has(slug))).toEqual([]);
  });
});
