import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SiteHeader } from "@/components/site-header";
import { renderedLinks } from "@/lib/test-utils";

describe("SiteHeader", () => {
  it("links the name home and shows only Requests and Admin, with Admin going to /admin", () => {
    const markup = renderToStaticMarkup(<SiteHeader />);

    expect(renderedLinks(markup).map(({ text, href }) => [text, href])).toEqual(
      [
        ["WorkBot", "/"],
        ["Requests", "/requests"],
        ["Admin", "/admin"],
      ],
    );
  });
});
