import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SiteHeader } from "@/components/site-header";

function links(markup: string) {
  return [...markup.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(
    ([, href, text]) => [text, href],
  );
}

describe("SiteHeader", () => {
  it("links the name home and shows the Requests and Admin links", () => {
    const markup = renderToStaticMarkup(<SiteHeader />);

    expect(links(markup)).toEqual([
      ["WorkBot", "/"],
      ["Requests", "/requests"],
      ["Admin", "/settings"],
    ]);
  });
});
