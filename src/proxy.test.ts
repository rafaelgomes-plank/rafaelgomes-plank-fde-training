import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { config, proxy, VISITOR_COOKIE } from "@/proxy";

const EXISTING = "8f0c5b8e-2d6a-4c1e-9b7a-3f5d2e1c0a9b";

function request(url: string, cookie?: string) {
  return new NextRequest(url, {
    headers: cookie ? { cookie: `${VISITOR_COOKIE}=${cookie}` } : {},
  });
}

// NextResponse.next() passes changed request headers on with this prefix.
function forwardedCookie(response: Response) {
  return response.headers.get("x-middleware-request-cookie");
}

describe("proxy", () => {
  it("gives a new visitor an httpOnly visitor cookie and forwards it", () => {
    const response = proxy(request("https://workbot.test/requests/new"));

    const cookie = response.cookies.get(VISITOR_COOKIE);
    expect(cookie?.value).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
    });
    expect(forwardedCookie(response)).toContain(
      `${VISITOR_COOKIE}=${cookie?.value}`,
    );
  });

  it("gives each new visitor a different id", () => {
    const ids = [1, 2].map(
      () =>
        proxy(request("https://workbot.test/")).cookies.get(VISITOR_COOKIE)
          ?.value,
    );

    expect(ids[0]).not.toBe(ids[1]);
  });

  it("leaves a visitor's existing cookie alone", () => {
    const response = proxy(request("https://workbot.test/requests", EXISTING));

    expect(response.cookies.get(VISITOR_COOKIE)).toBeUndefined();
    expect(forwardedCookie(response)).toBeNull();
  });

  it("skips API routes, Next.js assets and the favicon", () => {
    const [matcher] = config.matcher;
    const matches = (path: string) =>
      new RegExp(`^${matcher.replace("/(", "/(?:")}$`).test(path);

    expect(matches("/requests/new")).toBe(true);
    expect(matches("/")).toBe(true);
    expect(matches("/api/health")).toBe(false);
    expect(matches("/_next/static/chunk.js")).toBe(false);
    expect(matches("/favicon.ico")).toBe(false);
  });

  describe("a post to the new-request page", () => {
    function post(headers: Record<string, string>, path = "/requests/new") {
      return proxy(
        new NextRequest(`https://workbot.test${path}`, {
          method: "POST",
          headers: { cookie: `${VISITOR_COOKIE}=${EXISTING}`, ...headers },
        }),
      );
    }

    it("is refused with 413 over the document limit, before its body is read", () => {
      expect(post({ "content-length": "4564001" }).status).toBe(413);
    });

    it("is refused without a length", () => {
      expect(post({}).status).toBe(413);
    });

    it("passes at the document limit", () => {
      expect(post({ "content-length": "4564000" }).status).toBe(200);
    });

    it("isn't held to it on other pages, where recordings are sent", () => {
      expect(post({}, "/requests/abc").status).toBe(200);
    });
  });
});
