import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";

import PolicyPage, { generateStaticParams } from "@/app/policies/[slug]/page";
import { renderedLinks } from "@/lib/test-utils";

async function renderPolicy(slug: string) {
  const errors: unknown[] = [];
  const { prelude } = await prerender(
    PolicyPage({
      params: Promise.resolve({ slug }),
      searchParams: Promise.resolve({}),
    }),
    { onError: (error) => void errors.push(error) },
  );
  return { markup: await new Response(prelude).text(), errors };
}

describe("PolicyPage", () => {
  it("prerenders every policy", () => {
    expect(generateStaticParams()).toHaveLength(9);
    expect(generateStaticParams()).toContainEqual({ slug: "travel" });
  });

  it("renders the title, updated date and Markdown body, with a link back", async () => {
    const { markup, errors } = await renderPolicy("travel");

    expect(errors).toEqual([]);
    expect(markup).toContain(">Travel</h1>");
    expect(markup).toContain("December 16, 2026");
    expect(markup).toMatch(
      /<h2[^>]*>Booking flights, trains, hotels and cars<\/h2>/,
    );
    expect(markup).toMatch(/<ul[^>]*>\s*<li><strong[^>]*>Flights:/);
    expect(renderedLinks(markup)).toContainEqual(
      expect.objectContaining({ text: "All policies", href: "/policies" }),
    );
    expect(renderedLinks(markup)).toContainEqual(
      expect.objectContaining({ text: "Expenses", href: "/policies/expenses" }),
    );
  });

  it("shows the 404 page for an unknown slug", async () => {
    const { errors } = await renderPolicy("unknown");

    expect(errors).toContainEqual(
      expect.objectContaining({ digest: expect.stringContaining("404") }),
    );
  });
});
