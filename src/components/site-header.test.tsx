import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SiteHeader } from "@/components/site-header";
import { renderedLinks } from "@/lib/test-utils";

describe("SiteHeader", () => {
  it("links the name home and shows Chat, Requests, Policies and Admin in that order", () => {
    const markup = renderToStaticMarkup(<SiteHeader />);

    expect(renderedLinks(markup).map(({ text, href }) => [text, href])).toEqual(
      [
        ["WorkBot", "/"],
        ["Chat", "/chat"],
        ["Requests", "/requests"],
        ["Policies", "/policies"],
        ["Admin", "/admin"],
      ],
    );
  });
});
