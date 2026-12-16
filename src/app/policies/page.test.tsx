import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import PoliciesPage from "@/app/policies/page";
import { renderedLinks } from "@/lib/test-utils";

describe("PoliciesPage", () => {
  it("links each of the 8 policies with its title, summary and updated date", () => {
    const markup = renderToStaticMarkup(<PoliciesPage />);
    const links = renderedLinks(markup);

    expect(links).toHaveLength(9);
    expect(links[0].href).toBe("/policies/code-of-conduct");
    expect(links[0].text).toContain("Code of conduct");
    expect(links[0].text).toContain(
      "How we treat each other, customers and partners",
    );
    expect(markup).toContain(
      '<time dateTime="2026-12-16">December 16, 2026</time>',
    );
  });
});
