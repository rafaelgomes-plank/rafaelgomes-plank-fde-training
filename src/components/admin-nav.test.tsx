import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminNav } from "@/components/admin-nav";

const navigation = vi.hoisted(() => ({ pathname: "/admin" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
}));

function links(markup: string) {
  return [...markup.matchAll(/<a ([^>]*)>([^<]+)<\/a>/g)].map(
    ([, attributes, text]) => ({
      text,
      href: attributes.match(/href="([^"]+)"/)?.[1],
      current: attributes.includes('aria-current="page"'),
    }),
  );
}

describe("AdminNav", () => {
  beforeEach(() => {
    navigation.pathname = "/admin";
  });

  it("links Overview to /admin and Settings to /admin/settings", () => {
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(markup).toContain('aria-label="Admin"');
    expect(links(markup).map(({ text, href }) => [text, href])).toEqual([
      ["Overview", "/admin"],
      ["Settings", "/admin/settings"],
    ]);
  });

  it("highlights Overview on /admin", () => {
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(links(markup).map(({ current }) => current)).toEqual([true, false]);
  });

  it("highlights Settings on /admin/settings", () => {
    navigation.pathname = "/admin/settings";
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(links(markup).map(({ current }) => current)).toEqual([false, true]);
  });

  it("keeps Settings highlighted on pages under /admin/settings", () => {
    navigation.pathname = "/admin/settings/deployment";
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(links(markup).map(({ current }) => current)).toEqual([false, true]);
  });

  it("highlights nothing on a page that matches neither link", () => {
    navigation.pathname = "/admin/unknown";
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(links(markup).map(({ current }) => current)).toEqual([false, false]);
  });
});
