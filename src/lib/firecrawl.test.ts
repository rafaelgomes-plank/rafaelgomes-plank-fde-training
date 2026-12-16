import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FIRECRAWL_URL, FirecrawlError, fetchRendered } from "@/lib/firecrawl";
import { MAX_BODY_BYTES, WebError } from "@/lib/web";

vi.mock("node:dns", async (original) => {
  const dns = await original<typeof import("node:dns")>();
  const lookup = (_name: string, _options: unknown, done: CallableFunction) =>
    done(null, [{ address: "8.8.8.8", family: 4 }]);
  return { ...dns, default: { ...dns, lookup }, lookup };
});

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const url = "https://example.com/list";

function reply(metadata: object = {}, rawHtml = "<p>Drawn</p>") {
  return Response.json({
    success: true,
    data: { rawHtml, metadata: { url, statusCode: 200, ...metadata } },
  });
}

describe("fetchRendered", () => {
  it("returns the drawn page and its final address", async () => {
    fetchMock.mockResolvedValueOnce(
      reply({ url: "https://example.com/moved", contentType: "text/html" }),
    );

    expect(await fetchRendered(url, "fc-key")).toEqual({
      url: "https://example.com/moved",
      html: "<p>Drawn</p>",
      type: "text/html",
      cut: false,
    });
    const [endpoint, init] = fetchMock.mock.calls[0];
    expect(endpoint).toBe(FIRECRAWL_URL);
    expect(init?.headers).toMatchObject({ Authorization: "Bearer fc-key" });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      url,
      formats: ["rawHtml"],
      onlyMainContent: false,
      headers: { "User-Agent": "WorkBot/0.1" },
      proxy: "basic",
      maxAge: 0,
    });
  });

  it("never sends a private address to Firecrawl", async () => {
    await expect(fetchRendered("http://10.0.0.5/", "k")).rejects.toThrow(
      WebError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a page that ended on a private address", async () => {
    fetchMock.mockResolvedValueOnce(reply({ url: "http://169.254.169.254/" }));

    await expect(fetchRendered(url, "k")).rejects.toThrow(
      /private or internal address/,
    );
  });

  it("reports a missing page as an error with its status", async () => {
    fetchMock.mockResolvedValueOnce(reply({ statusCode: 404 }));

    const error = await fetchRendered(url, "k").catch((e) => e);
    expect(error).toBeInstanceOf(WebError);
    expect(error.message).toBe("example.com answered HTTP 404");
    expect(error.status).toBe(404);
  });

  it("refuses content that isn't text", async () => {
    fetchMock.mockResolvedValueOnce(reply({ contentType: "application/pdf" }));

    await expect(fetchRendered(url, "k")).rejects.toThrow(/isn't text/);
  });

  it("cuts a page that is too long", async () => {
    fetchMock.mockResolvedValueOnce(reply({}, "x".repeat(MAX_BODY_BYTES + 1)));

    const { html, cut } = await fetchRendered(url, "k");
    expect(html).toHaveLength(MAX_BODY_BYTES);
    expect(cut).toBe(true);
  });

  it.each([
    [
      "is out of credits",
      () => Response.json({ error: "Insufficient credits" }, { status: 402 }),
      "Firecrawl answered HTTP 402: Insufficient credits",
      false,
    ],
    [
      "sends something else",
      () => new Response("<html>oops</html>"),
      "Firecrawl sent an unexpected reply",
      false,
    ],
    [
      "can't be reached",
      () => Promise.reject(new TypeError("fetch failed")),
      "Couldn't reach Firecrawl: fetch failed",
      true,
    ],
  ])(
    "throws a FirecrawlError when it %s",
    async (_, answer, message, unreachable) => {
      fetchMock.mockImplementationOnce(async () => answer());

      const error = await fetchRendered(url, "k").catch((e) => e);
      expect(error).toBeInstanceOf(FirecrawlError);
      expect(error).toMatchObject({ message, unreachable });
    },
  );
});
