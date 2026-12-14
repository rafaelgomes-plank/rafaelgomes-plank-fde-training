import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import Home from "@/app/page";
import { renderedLinks } from "@/lib/test-utils";

describe("Home", () => {
  it("links to the chat first, then to Settings", () => {
    const markup = renderToStaticMarkup(<Home />);

    expect(renderedLinks(markup).map(({ text, href }) => [text, href])).toEqual(
      [
        ["Chat with WorkBot", "/chat"],
        ["Settings", "/admin/settings"],
      ],
    );
  });
});
