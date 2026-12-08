import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import Home from "@/app/page";
import { renderedLinks } from "@/lib/test-utils";

describe("Home", () => {
  it("links the Settings button to /admin/settings", () => {
    const markup = renderToStaticMarkup(<Home />);

    expect(
      renderedLinks(markup)
        .filter(({ text }) => text === "Settings")
        .map(({ href }) => href),
    ).toEqual(["/admin/settings"]);
  });
});
