import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import PolicyPage, { generateStaticParams } from "@/app/policies/[slug]/page";
import { renderedLinks } from "@/lib/test-utils";

function renderPolicy(slug: string) {
  return PolicyPage({
    params: Promise.resolve({ slug }),
    searchParams: Promise.resolve({}),
  }).then(renderToStaticMarkup);
}

describe("PolicyPage", () => {
  it("prerenders every policy", () => {
    expect(generateStaticParams()).toHaveLength(8);
    expect(generateStaticParams()).toContainEqual({ slug: "travel" });
  });

  it("renders the title, updated date and Markdown body, with a link back", async () => {
    const markup = await renderPolicy("travel");

    expect(markup).toContain(">Travel</h1>");
    expect(markup).toContain("October 21, 2026");
    expect(markup).toMatch(/<h2[^>]*>Booking<\/h2>/);
    expect(markup).toMatch(/<ul[^>]*>\s*<li><strong[^>]*>Flights:/);
    expect(renderedLinks(markup)).toContainEqual(
      expect.objectContaining({ text: "All policies", href: "/policies" }),
    );
    expect(renderedLinks(markup)).toContainEqual(
      expect.objectContaining({ text: "Expenses", href: "/policies/expenses" }),
    );
  });

  it("shows the 404 page for an unknown slug", async () => {
    await expect(renderPolicy("unknown")).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
  });
});
