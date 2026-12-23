import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BRAVE_SEARCH_URL,
  checkUrl,
  extractText,
  fetchPage,
  MAX_BODY_BYTES,
  MAX_PAGE_CHARS,
  MAX_REDIRECTS,
  PrivateAddressError,
  readPage,
  searchWeb,
  WebError,
} from "@/lib/web";

// web.ts fetches with undici, so this sends its requests to the stub.
vi.mock("undici", async (original) => ({
  ...(await original<typeof import("undici")>()),
  fetch: (...args: Parameters<typeof fetch>) => fetch(...args),
}));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function html(body: string, init: ResponseInit = {}) {
  return new Response(body, {
    ...init,
    headers: { "content-type": "text/html; charset=utf-8", ...init.headers },
  });
}

function redirect(location: string) {
  return new Response(null, { status: 302, headers: { location } });
}

function requestedUrls() {
  return fetchMock.mock.calls.map(([url]) => String(url));
}

describe("checkUrl", () => {
  it.each([
    "http://10.0.0.5/",
    "http://172.16.0.1/",
    "http://172.31.255.255/",
    "http://192.168.1.1/",
    "http://100.64.0.1/",
    "http://100.127.255.254/",
    "http://169.254.169.254/latest/meta-data/",
    "http://127.0.0.1/",
    "http://0.0.0.0/",
    "http://0x7f.1/",
    "http://2130706433/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[::ffff:169.254.169.254]/",
    "http://[fd00::1]/",
    "http://[fe80::1]/",
    "http://[::127.0.0.1]/",
    "http://[64:ff9b::7f00:1]/",
    "http://[2002:7f00:1::]/",
    "http://[::ffff:0:169.254.169.254]/",
    "http://[64:ff9b:1::a9fe:a9fe]/",
    "http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/",
    "http://[ff02::1]/",
    "http://192.0.0.8/",
    "http://198.18.0.1/",
    "http://224.0.0.1/",
    "http://255.255.255.255/",
    "http://localhost:3000/",
    "http://LOCALHOST/",
    "http://localhost./",
    "http://api.localhost/",
    "http://metadata.google.internal/",
    "https://db.corp.internal/",
    "http://printer.local/",
    "http://printer.LOCAL./",
    "http://nas.lan/",
    "http://metadata/",
  ])("refuses %s", (url) => {
    expect(() => checkUrl(url)).toThrow(WebError);
  });

  it.each([
    "file:///etc/passwd",
    "ftp://example.com/",
    "data:text/html,hi",
    "javascript:alert(1)",
    "gopher://example.com/",
  ])("refuses the scheme of %s", (url) => {
    expect(() => checkUrl(url)).toThrow(/Only http and https/);
  });

  it("refuses text that isn't a URL", () => {
    expect(() => checkUrl("not a url")).toThrow(/not a valid URL/);
  });

  it.each([
    "https://example.com/",
    "http://8.8.8.8/",
    "http://100.128.0.1/",
    "http://172.32.0.1/",
    "http://[2606:4700::1111]/",
    "http://[2001:4860:4860::8888]/",
    "http://[::ffff:8.8.8.8]/",
    "http://198.20.0.1/",
    "https://internal.example.com/",
  ])("allows the public address %s", (url) => {
    expect(checkUrl(url).href).toBe(new URL(url).href);
  });
});

describe("readPage", () => {
  it("refuses a blocked URL without fetching it", async () => {
    await expect(readPage("http://localhost/")).rejects.toThrow(WebError);
    await expect(readPage("file:///etc/passwd")).rejects.toThrow(WebError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("follows redirects by hand and checks every hop", async () => {
    fetchMock
      .mockResolvedValueOnce(redirect("/moved"))
      .mockResolvedValueOnce(redirect("https://other.example.org/final"))
      .mockResolvedValueOnce(html("<p>Arrived</p>"));

    expect(await readPage("https://example.com/start")).toEqual({
      url: "https://other.example.org/final",
      text: "Arrived",
    });
    expect(requestedUrls()).toEqual([
      "https://example.com/start",
      "https://example.com/moved",
      "https://other.example.org/final",
    ]);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.redirect).toBe("manual");
    }
  });

  it("refuses a redirect to a blocked address and never requests it", async () => {
    fetchMock.mockResolvedValueOnce(
      redirect("http://169.254.169.254/latest/meta-data/"),
    );

    await expect(readPage("https://example.com/")).rejects.toThrow(
      new WebError("The page redirected to an address that isn't allowed"),
    );
    expect(requestedUrls()).toEqual(["https://example.com/"]);
  });

  it.each([
    "http://printer.local/secret",
    "ftp://secret.example.com/",
    "http://[secret",
  ])("doesn't repeat a refused redirect to %s", async (location) => {
    fetchMock.mockResolvedValueOnce(redirect(location));

    await expect(readPage("https://example.com/")).rejects.toThrow(
      new WebError("The page redirected to an address that isn't allowed"),
    );
    expect(requestedUrls()).toEqual(["https://example.com/"]);
  });

  it("doesn't repeat a redirect whose name points to a private address", async () => {
    fetchMock
      .mockResolvedValueOnce(redirect("https://secret.example.com/"))
      .mockRejectedValueOnce(
        new TypeError("fetch failed", {
          cause: new PrivateAddressError("secret.example.com"),
        }),
      );

    await expect(readPage("https://example.com/")).rejects.toThrow(
      new WebError("The page redirected to an address that isn't allowed"),
    );
  });

  it.each([
    ["its header", "text/html; charset=ISO-8859-1", ""],
    ["a meta tag", "text/html", '<meta charset="iso-8859-1">'],
    [
      "an http-equiv tag",
      "text/html",
      '<meta http-equiv="Content-Type" content="text/html; charset=ISO-8859-1">',
    ],
  ])("reads an ISO-8859-1 page named by %s", async (_, type, head) => {
    fetchMock.mockResolvedValueOnce(
      new Response(Buffer.from(`${head}<p>café</p>`, "latin1"), {
        headers: { "content-type": type },
      }),
    );

    expect((await readPage("https://example.com/")).text).toBe("café");
  });

  it.each(["text/html; charset=nonsense", "text/html"])(
    "reads UTF-8 when %s names no charset it knows",
    async (type) => {
      fetchMock.mockResolvedValueOnce(
        new Response('<meta charset="utf-16"><p>café</p>', {
          headers: { "content-type": type },
        }),
      );

      expect((await readPage("https://example.com/")).text).toBe("café");
    },
  );

  it(`gives up after ${MAX_REDIRECTS} redirects`, async () => {
    fetchMock.mockImplementation(async () => redirect("/again"));

    await expect(readPage("https://example.com/")).rejects.toThrow(
      /More than 5 redirects/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(MAX_REDIRECTS + 1);
  });

  it("refuses a redirect without a location", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 301 }));

    await expect(readPage("https://example.com/")).rejects.toThrow(
      /without a location/,
    );
  });

  it("reports an error status", async () => {
    fetchMock.mockResolvedValueOnce(html("Not here", { status: 404 }));

    const error = await readPage("https://example.com/gone").catch((e) => e);
    expect(error).toEqual(new WebError("example.com answered HTTP 404", 404));
    expect(error.status).toBe(404);
  });

  it("reports a host it can't reach", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(readPage("https://down.example.com/")).rejects.toThrow(
      "Couldn't reach down.example.com: fetch failed",
    );
  });

  it("refuses content that isn't text", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("%PDF", { headers: { "content-type": "application/pdf" } }),
    );

    await expect(readPage("https://example.com/a.pdf")).rejects.toThrow(
      "The page from example.com isn't text",
    );
  });

  it("returns plain text as it is", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("  line one\nline two  ", {
        headers: { "content-type": "text/plain" },
      }),
    );

    const { text } = await readPage("https://example.com/a.txt");
    expect(text).toBe("line one\nline two");
  });

  it("reads at most 512 KB of a body", async () => {
    const filler = "x".repeat(MAX_BODY_BYTES);
    fetchMock.mockResolvedValueOnce(
      html(`<p>start</p><script>${filler}</script><p>end</p>`),
    );

    const { text } = await readPage("https://example.com/");
    expect(text).toContain("start");
    expect(text).not.toContain("end");
  });

  it("drops a character the 512 KB cap cuts in half", async () => {
    const body = "a".repeat(MAX_BODY_BYTES - 1) + "€";
    fetchMock.mockResolvedValueOnce(
      new Response(body, { headers: { "content-type": "text/plain" } }),
    );

    const { text } = await readPage("https://example.com/");
    expect(text).not.toContain("\uFFFD");
  });

  it("reports a body that fails halfway as a WebError", async () => {
    let sent = false;
    const failing = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent) {
          controller.error(new Error("The operation timed out"));
          return;
        }
        sent = true;
        controller.enqueue(new TextEncoder().encode("partial"));
      },
    });
    fetchMock.mockResolvedValueOnce(
      new Response(failing, { headers: { "content-type": "text/plain" } }),
    );

    await expect(readPage("https://slow.example.com/")).rejects.toThrow(
      new WebError(
        "Couldn't read the page from slow.example.com: The operation timed out",
      ),
    );
  });

  it("stops reading a body that never ends", async () => {
    const chunk = new Uint8Array(64 * 1024).fill(97);
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.byteLength;
        controller.enqueue(chunk);
      },
    });
    fetchMock.mockResolvedValueOnce(
      new Response(endless, { headers: { "content-type": "text/plain" } }),
    );

    const { text } = await readPage("https://example.com/stream");
    expect(text.length).toBeLessThanOrEqual(MAX_PAGE_CHARS + 40);
    expect(pulled).toBeLessThan(MAX_BODY_BYTES * 2);
  });
});

describe("fetchPage", () => {
  it("returns the HTML as sent and the final address, and names WorkBot", async () => {
    const page = "<nav>Menu</nav><p>Hello</p>";
    fetchMock
      .mockResolvedValueOnce(redirect("/moved"))
      .mockResolvedValueOnce(html(page));

    expect(await fetchPage("https://example.com/start")).toEqual({
      url: "https://example.com/moved",
      html: page,
      type: "text/html; charset=utf-8",
      cut: false,
    });
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.headers).toEqual({ "User-Agent": "WorkBot/0.1" });
    }
  });

  it("asks before it follows a redirect", async () => {
    fetchMock.mockResolvedValueOnce(redirect("/private"));
    const beforeRedirect = vi.fn().mockRejectedValue(new Error("not allowed"));

    await expect(
      fetchPage("https://example.com/start", { beforeRedirect }),
    ).rejects.toThrow("not allowed");
    expect(String(beforeRedirect.mock.calls[0][0])).toBe(
      "https://example.com/private",
    );
    expect(requestedUrls()).toEqual(["https://example.com/start"]);
  });

  it("says when the page was cut", async () => {
    fetchMock.mockResolvedValueOnce(html("x".repeat(MAX_BODY_BYTES + 1)));

    const { cut, html: body } = await fetchPage("https://example.com/");
    expect(cut).toBe(true);
    expect(body).toHaveLength(MAX_BODY_BYTES);
  });
});

describe("an abort signal", () => {
  it.each([
    ["readPage", (s: AbortSignal) => readPage("https://example.com/", s)],
    ["searchWeb", (s: AbortSignal) => searchWeb("q", 5, "k", s)],
  ])("stops a %s request that is under way", async (_, start) => {
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener("abort", () =>
            reject(init!.signal!.reason),
          );
        }),
    );
    const controller = new AbortController();

    const pending = start(controller.signal);
    controller.abort(new Error("time is up"));

    await expect(pending).rejects.toThrow(/time is up/);
  });
});

describe("extractText", () => {
  it("drops scripts, styles and tags and keeps blocks as lines", () => {
    const page = `<!doctype html><html><head><title>T</title>
      <style>p { color: red }</style></head>
      <body><script>alert("x")</script><!-- note -->
      <h1>Expenses</h1><p>Meals up to <b>$50</b> a day.</p>
      <ul><li>Taxis</li><li>Trains &amp; buses</li></ul>
      <div>Line<br>break</div></body></html>`;

    expect(extractText(page)).toBe(
      "Expenses\nMeals up to $50 a day.\nTaxis\nTrains & buses\nLine\nbreak",
    );
  });

  it(`caps the text at ${MAX_PAGE_CHARS} characters`, () => {
    const text = extractText(`<p>${"a".repeat(MAX_PAGE_CHARS + 500)}</p>`);

    expect(text.startsWith("a".repeat(MAX_PAGE_CHARS))).toBe(true);
    expect(text).toContain("[cut at 8000 characters]");
    expect(text.replace(/\n\[cut.*$/, "")).toHaveLength(MAX_PAGE_CHARS);
  });
});

describe("searchWeb", () => {
  it("sends the query, count and key, and maps the results", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        web: {
          results: [
            {
              title: "EUR to USD",
              url: "https://rates.example.com/eur-usd",
              description: "Today <strong>1 EUR</strong> is 1.08 USD.",
            },
            { title: "No description", url: "https://example.org/" },
          ],
        },
      }),
    );

    const results = await searchWeb("eur to usd", 2, "brave-key");

    const [url, init] = fetchMock.mock.calls[0];
    const sent = new URL(String(url));
    expect(sent.origin + sent.pathname).toBe(BRAVE_SEARCH_URL);
    expect(sent.searchParams.get("q")).toBe("eur to usd");
    expect(sent.searchParams.get("count")).toBe("2");
    expect(init?.headers).toMatchObject({
      "X-Subscription-Token": "brave-key",
    });
    expect(results).toEqual([
      {
        title: "EUR to USD",
        url: "https://rates.example.com/eur-usd",
        description: "Today 1 EUR is 1.08 USD.",
      },
      { title: "No description", url: "https://example.org/", description: "" },
    ]);
  });

  it("leaves out results that aren't http or https", async () => {
    const urls = [
      "javascript:alert(1)",
      "file:///etc/passwd",
      "not a url",
      "http://example.com/",
      "https://example.org/",
    ];
    fetchMock.mockResolvedValueOnce(
      Response.json({
        web: { results: urls.map((url) => ({ title: "T", url })) },
      }),
    );

    const results = await searchWeb("q", 2, "k");

    expect(results.map(({ url }) => url)).toEqual([
      "http://example.com/",
      "https://example.org/",
    ]);
  });

  it("returns no results when Brave has no web section", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ type: "search" }));

    expect(await searchWeb("nothing", 5, "k")).toEqual([]);
  });

  it("reports an error status", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 429 }));

    await expect(searchWeb("q", 5, "k")).rejects.toThrow(
      "Brave Search answered HTTP 429",
    );
  });

  it("reports a reply that isn't the expected JSON", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>oops</html>"));

    await expect(searchWeb("q", 5, "k")).rejects.toThrow(/unexpected reply/);
  });
});
