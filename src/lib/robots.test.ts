import { beforeEach, describe, expect, it, vi } from "vitest";

import { siteRules } from "@/lib/robots";
import { fetchPage, WebError } from "@/lib/web";

vi.mock("@/lib/web", async (original) => ({
  ...(await original<typeof import("@/lib/web")>()),
  fetchPage: vi.fn(),
}));

const origin = "https://example.com";

function robots(text: string) {
  vi.mocked(fetchPage).mockResolvedValueOnce({
    url: `${origin}/robots.txt`,
    html: text,
    type: "text/plain",
    cut: false,
  });
}

beforeEach(() => {
  vi.mocked(fetchPage).mockReset();
});

describe("siteRules", () => {
  it("follows the rules for every crawler", async () => {
    robots("User-agent: *\nCrawl-delay: 5\nDisallow: /private\n");

    const rules = await siteRules(origin);
    expect(rules.allows(`${origin}/list?p=2`)).toBe(true);
    expect(rules.allows(`${origin}/private/list`)).toBe(false);
    expect(rules.delayMs).toBe(5000);
  });

  it("prefers the rules that name WorkBot", async () => {
    robots("User-agent: *\nDisallow: /\n\nUser-agent: workbot\nAllow: /\n");

    expect((await siteRules(origin)).allows(`${origin}/list`)).toBe(true);
  });

  it.each([
    ["no delay", "User-agent: *\nDisallow:", 1000],
    ["a delay that isn't a number", "User-agent: *\nCrawl-delay: soon", 1000],
    ["a delay over 30 seconds", "User-agent: *\nCrawl-delay: 120", 30_000],
  ])("handles %s", async (_, text, delayMs) => {
    robots(text);

    expect((await siteRules(origin)).delayMs).toBe(delayMs);
  });

  it("allows everything when there is no robots.txt", async () => {
    vi.mocked(fetchPage).mockRejectedValueOnce(new WebError("gone", 404));

    const rules = await siteRules(origin);
    expect(rules.allows(`${origin}/anything`)).toBe(true);
    expect(rules.delayMs).toBe(1000);
  });

  it.each([
    ["the server fails", new WebError("example.com answered HTTP 503", 503)],
    ["it can't be reached", new WebError("Couldn't reach example.com")],
  ])("refuses the site when %s", async (_, error) => {
    vi.mocked(fetchPage).mockRejectedValueOnce(error);

    await expect(siteRules(origin)).rejects.toThrow(
      `https://example.com/robots.txt couldn't be read, so the site isn't scraped: ${error.message}`,
    );
  });
});
