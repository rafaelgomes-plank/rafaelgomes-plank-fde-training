import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminNav } from "@/components/admin-nav";
import { renderedLinks as links } from "@/lib/test-utils";

const navigation = vi.hoisted(() => ({ pathname: "/admin" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
}));

describe("AdminNav", () => {
  beforeEach(() => {
    navigation.pathname = "/admin";
  });

  it("links to Overview, Assistant, Inbox, Tickets, Traces, Prompts, Evals and Settings in that order", () => {
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(markup).toContain('aria-label="Admin"');
    expect(links(markup).map(({ text, href }) => [text, href])).toEqual([
      ["Overview", "/admin"],
      ["Assistant", "/admin/assistant"],
      ["Inbox", "/admin/inbox"],
      ["Tickets", "/admin/tickets"],
      ["Traces", "/admin/traces"],
      ["Prompts", "/admin/prompts"],
      ["Evals", "/admin/evals"],
      ["Settings", "/admin/settings"],
    ]);
  });

  it("highlights Overview on /admin", () => {
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(links(markup).map(({ current }) => current)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it("highlights Assistant on /admin/assistant", () => {
    navigation.pathname = "/admin/assistant";
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(links(markup).map(({ current }) => current)).toEqual([
      false,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it("highlights Settings on /admin/settings", () => {
    navigation.pathname = "/admin/settings";
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(links(markup).map(({ current }) => current)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it("keeps Settings highlighted on pages under /admin/settings", () => {
    navigation.pathname = "/admin/settings/deployment";
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(links(markup).map(({ current }) => current)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it("highlights nothing on a page that matches no link", () => {
    navigation.pathname = "/admin/unknown";
    const markup = renderToStaticMarkup(<AdminNav />);

    expect(links(markup).map(({ current }) => current)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});
