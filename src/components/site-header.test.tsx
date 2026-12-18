import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SiteHeader } from "@/components/site-header";
import { renderedLinks } from "@/lib/test-utils";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

describe("SiteHeader", () => {
  it("links the name home and shows Chat, Voice, Dashboards, Requests, Policies, Settings and Admin in that order", () => {
    const markup = renderToStaticMarkup(<SiteHeader />);

    expect(renderedLinks(markup).map(({ text, href }) => [text, href])).toEqual(
      [
        ["WorkBot", "/"],
        ["Chat", "/chat"],
        ["Voice", "/voice"],
        ["Dashboards", "/dashboards"],
        ["Requests", "/requests"],
        ["Policies", "/policies"],
        ["Settings", "/settings"],
        ["Admin", "/admin"],
      ],
    );
  });
});
