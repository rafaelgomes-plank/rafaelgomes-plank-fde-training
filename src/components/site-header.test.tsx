import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SiteHeader } from "@/components/site-header";

describe("SiteHeader", () => {
  it("renders the title and navigation links", () => {
    const markup = renderToStaticMarkup(<SiteHeader />);

    expect(markup).toContain("WorkBot");
    expect(markup).toContain('href="/"');
    expect(markup).toContain('href="/settings"');
  });
});
