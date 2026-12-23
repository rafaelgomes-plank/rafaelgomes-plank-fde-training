import "server-only";

import { lookup } from "node:dns";
import { createServer, request as httpRequest } from "node:http";
import {
  type AddressInfo,
  BlockList,
  connect,
  isIP,
  type LookupFunction,
} from "node:net";
import { pipeline } from "node:stream";

import { HTMLElement, NodeType, parse, type Node } from "node-html-parser";
import { Agent, fetch, type RequestInit, type Response } from "undici";
import { z } from "zod";

export class WebError extends Error {
  constructor(
    message: string,
    // The HTTP status, when the site answered with an error.
    readonly status?: number,
  ) {
    super(message);
    this.name = "WebError";
  }
}

export class PrivateAddressError extends WebError {
  constructor(host: string) {
    super(`${host} is a private or internal address`);
  }
}

export const USER_AGENT = "WorkBot/0.1";

export const MAX_BODY_BYTES = 512 * 1024;
export const MAX_PAGE_CHARS = 8000;
export const MAX_REDIRECTS = 5;
export const TIMEOUT_MS = 10_000;

const BLOCKED = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  BLOCKED.addSubnet(address, prefix, "ipv4");
}
for (const [address, prefix] of [
  // Also IPv4-compatible addresses such as ::7f00:1.
  ["::", 96],
  // SIIT, NAT64, Teredo and 6to4 embed an IPv4 address.
  ["::ffff:0:0:0", 96],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["2001::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  BLOCKED.addSubnet(address, prefix, "ipv6");
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (isIP(host)) return isBlockedAddress(host);
  // A single label, such as localhost, is a name on the local network.
  if (!host.includes(".")) return true;
  return /\.(localhost|local|lan|internal)$/.test(host);
}

function isBlockedAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 0) return false;
  return BLOCKED.check(address, version === 4 ? "ipv4" : "ipv6");
}

export function checkUrl(raw: string): URL {
  const url = URL.parse(raw);
  if (!url) throw new WebError(`"${raw}" is not a valid URL`);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebError(
      `Only http and https URLs can be read, not ${url.protocol}`,
    );
  }
  if (isBlockedHost(url.hostname)) {
    throw new PrivateAddressError(url.hostname);
  }
  return url;
}

// Refuses a name that points to a private address, even next to a public one.
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    if (addresses.some(({ address }) => isBlockedAddress(address))) {
      return callback(new PrivateAddressError(hostname), "", 0);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

// Connects only to the addresses that publicLookup checked, so a name can't change in between.
const publicOnly = new Agent({ connect: { lookup: publicLookup } });

// For a page that something else fetches: checkUrl, and what the name points to.
export async function checkPublic(raw: string): Promise<URL> {
  const url = checkUrl(raw);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  await new Promise<void>((resolve, reject) => {
    publicLookup(host, { all: true }, (error) => {
      if (!error) return resolve();
      if (error instanceof WebError) return reject(error);
      reject(new WebError(`Couldn't reach ${url.host}: ${error.message}`));
    });
  });
  return url;
}

// What bounds compares: a file's path, or a site's host and port.
function placeOf({ protocol, href, pathname, hostname, port }: URL): string {
  if (protocol === "file:") return pathname;
  if (protocol === "http:") return `${hostname}:${port || 80}`;
  if (protocol === "https:") return `${hostname}:${port || 443}`;
  return href;
}

export type Bounds = (address: string) => Promise<LookupFunction>;

// Allows public addresses, and `start` even if it's private or a file. Throws
// for the rest, and resolves with the lookup to connect with.
export function bounds(start: string): Bounds {
  const isPublic = checkPublic(start).then(
    () => true,
    // A name that didn't resolve stays under the public rule.
    (error) =>
      !start.startsWith("file:") && !(error instanceof PrivateAddressError),
  );
  return async (address) => {
    const isStart = placeOf(new URL(address)) === placeOf(new URL(start));
    if (isStart && !(await isPublic)) return lookup;
    await checkPublic(address);
    return publicLookup;
  };
}

// Allows public addresses only.
export const publicBounds: Bounds = async (address) => {
  await checkPublic(address);
  return publicLookup;
};

// A local, read-only HTTP proxy that refuses what `check` refuses. HTTPS passes
// through encrypted, so its methods can't be checked here.
export async function startProxy(check: Bounds) {
  const proxy = createServer(async (from, response) => {
    const { url = "", method = "", headers } = from;
    if (!["GET", "HEAD"].includes(method)) return response.destroy();
    const found = await check(url).catch(() => undefined);
    if (!found) return response.destroy();
    try {
      const to = httpRequest(
        url,
        { method, headers, lookup: found },
        (reply) => {
          response.writeHead(reply.statusCode ?? 502, reply.headers);
          pipeline(reply, response, () => {});
        },
      );
      pipeline(from, to, () => {});
      to.on("error", () => response.destroy());
    } catch {
      // Chrome only sends http addresses here, but any local program can send others.
      response.destroy();
    }
  });
  proxy.on("connect", async ({ url }, socket, head) => {
    socket.on("error", () => {});
    const target = URL.parse(`https://${url}`);
    const found = target && (await check(target.href).catch(() => undefined));
    if (!found) return socket.destroy();
    const host = target.hostname.replace(/^\[|\]$/g, "");
    const port = Number(target.port || 443);
    const to = connect({ host, port, lookup: found }, () => {
      socket.write("HTTP/1.1 200 OK\r\n\r\n");
      to.write(head);
    });
    pipeline(socket, to, socket, () => {});
  });
  await new Promise<void>((resolve) =>
    proxy.listen(0, "127.0.0.1", () => resolve()),
  );
  // So that it never keeps a command running.
  proxy.unref();
  const { port } = proxy.address() as AddressInfo;
  return { address: `127.0.0.1:${port}`, close: () => proxy.close() };
}

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : "unknown error";
}

async function request(
  url: URL | string,
  init: RequestInit = {},
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      dispatcher: publicOnly,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    if (cause instanceof WebError) throw cause;
    throw new WebError(
      `Couldn't reach ${new URL(url).host}: ${reasonOf(error)}`,
    );
  }
}

function isRedirect(status: number) {
  return status >= 300 && status < 400;
}

type FetchOptions = {
  signal?: AbortSignal;
  // Called with each redirect's address before it is followed. Throws to refuse it.
  beforeRedirect?(url: URL): Promise<void>;
};

// The site chose the refused address, so the message doesn't repeat it.
const REDIRECT_REFUSED = "The page redirected to an address that isn't allowed";

function checkRedirect(location: string, from: URL): URL {
  try {
    return checkUrl(new URL(location, from).href);
  } catch {
    throw new WebError(REDIRECT_REFUSED);
  }
}

async function fetchChecked(
  raw: string,
  { signal, beforeRedirect }: FetchOptions,
): Promise<{ response: Response; url: URL }> {
  let url = checkUrl(raw);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await request(
      url,
      { redirect: "manual", headers: { "User-Agent": USER_AGENT } },
      signal,
    ).catch((error) => {
      // After a redirect, the name that resolved to a private address is the site's choice.
      if (hop > 0 && error instanceof PrivateAddressError) {
        throw new WebError(REDIRECT_REFUSED);
      }
      throw error;
    });
    if (!isRedirect(response.status)) return { response, url };
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) {
      throw new WebError(`${url.host} redirected without a location`);
    }
    url = checkRedirect(location, url);
    await beforeRedirect?.(url);
  }
  throw new WebError(`More than ${MAX_REDIRECTS} redirects`);
}

type Body = { text: string; cut: boolean };

// The charset in the header, or else in an HTML page's meta tag.
function charsetOf(type: string, body: Buffer): string | undefined {
  const header = /charset\s*=\s*["']?([\w.:-]+)/i.exec(type)?.[1];
  if (header || !/html/i.test(type)) return header;
  const head = body.toString("latin1", 0, 1024);
  const meta = /<meta\s[^>]*charset\s*=\s*["']?([\w.:-]+)/i.exec(head)?.[1];
  // A tag that reads as ASCII can't be in UTF-16.
  if (!meta?.toLowerCase().startsWith("utf-16")) return meta;
}

function decoderFor(charset = "utf-8") {
  try {
    return new TextDecoder(charset);
  } catch {
    return new TextDecoder();
  }
}

function decode(chunks: Uint8Array[], type: string, cut: boolean): Body {
  const body = Buffer.concat(chunks);
  // Streaming drops a character cut in half at the cap instead of decoding it as U+FFFD.
  const decoder = decoderFor(charsetOf(type, body));
  return { text: decoder.decode(body, { stream: cut }), cut };
}

async function readCapped(
  response: Response,
  type: string,
  host: string,
): Promise<Body> {
  if (!response.body) return { text: "", cut: false };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < MAX_BODY_BYTES) {
      const { done, value } = await reader.read();
      if (done) return decode(chunks, type, false);
      chunks.push(value.subarray(0, MAX_BODY_BYTES - size));
      size += value.byteLength;
    }
    return decode(chunks, type, true);
  } catch (error) {
    throw new WebError(
      `Couldn't read the page from ${host}: ${reasonOf(error)}`,
    );
  } finally {
    await reader.cancel().catch(() => {});
  }
}

const DROPPED = "script, style, noscript, template, svg, iframe, head";

const BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "BR",
  "DD",
  "DIV",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "FORM",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HR",
  "LI",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "TABLE",
  "TD",
  "TH",
  "TR",
  "UL",
]);

function collectText(node: Node, parts: string[]) {
  if (node.nodeType === NodeType.TEXT_NODE) {
    parts.push(node.text);
    return;
  }
  if (!(node instanceof HTMLElement)) return;
  const block = BLOCK_TAGS.has(node.tagName);
  if (block) parts.push("\n");
  for (const child of node.childNodes) collectText(child, parts);
  if (block) parts.push("\n");
}

function cap(text: string): string {
  if (text.length <= MAX_PAGE_CHARS) return text;
  return `${text.slice(0, MAX_PAGE_CHARS)}\n[cut at ${MAX_PAGE_CHARS} characters]`;
}

export function parseHtml(html: string): HTMLElement {
  // The parser keeps these as text.
  const markup = html.replace(/<!doctype[^>]*>|<\?xml[^>]*>/gi, "");
  return parse(markup, { comment: false });
}

// Removes what it leaves out from `root`. `without` is a selector for more to leave out.
export function pageText(root: HTMLElement, without?: string): string {
  const dropped = without ? `${DROPPED}, ${without}` : DROPPED;
  for (const element of root.querySelectorAll(dropped)) element.remove();
  const parts: string[] = [];
  collectText(root, parts);
  const lines = parts
    .join("")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return lines.join("\n");
}

export function extractText(html: string): string {
  return cap(pageText(parseHtml(html)));
}

const TEXT_TYPE = /^(text\/|application\/(json|xml|xhtml\+xml))/;

export function isText(type: string): boolean {
  return TEXT_TYPE.test(type);
}

export type FetchedPage = {
  // The address the page was read from, after any redirects.
  url: string;
  // As the site sent it. Plain text when `type` isn't HTML.
  html: string;
  type: string;
  // True when the page was longer than MAX_BODY_BYTES.
  cut: boolean;
};

export async function fetchPage(
  url: string,
  options: FetchOptions = {},
): Promise<FetchedPage> {
  const { response, url: final } = await fetchChecked(url, options);
  if (!response.ok) {
    await response.body?.cancel();
    throw new WebError(
      `${final.host} answered HTTP ${response.status}`,
      response.status,
    );
  }
  const type = response.headers.get("content-type") ?? "text/html";
  if (!isText(type)) {
    await response.body?.cancel();
    throw new WebError(`The page from ${final.host} isn't text`);
  }
  const { text, cut } = await readCapped(response, type, final.host);
  return { url: final.href, html: text, type, cut };
}

export function isHtml({ type }: FetchedPage): boolean {
  return /html/.test(type);
}

// `url` is the address the page was read from, after any redirects.
export type WebPage = { url: string; text: string };

export async function readPage(
  url: string,
  signal?: AbortSignal,
): Promise<WebPage> {
  const page = await fetchPage(url, { signal });
  const text = isHtml(page) ? extractText(page.html) : cap(page.html.trim());
  return { url: page.url, text };
}

export const BRAVE_SEARCH_URL =
  "https://api.search.brave.com/res/v1/web/search";

export type SearchResult = { title: string; url: string; description: string };

const braveResponseSchema = z.object({
  web: z
    .object({
      results: z.array(
        z.object({
          title: z.string(),
          url: z.string(),
          description: z.string().optional(),
        }),
      ),
    })
    .optional(),
});

export async function searchWeb(
  query: string,
  count: number,
  key: string,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const url = new URL(BRAVE_SEARCH_URL);
  url.searchParams.set("q", query);
  url.searchParams.set("count", String(count));
  const response = await request(
    url,
    { headers: { Accept: "application/json", "X-Subscription-Token": key } },
    signal,
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new WebError(`Brave Search answered HTTP ${response.status}`);
  }
  const parsed = braveResponseSchema.safeParse(
    await response.json().catch(() => undefined),
  );
  if (!parsed.success)
    throw new WebError("Brave Search sent an unexpected reply");
  return (parsed.data.web?.results ?? [])
    .filter((result) => /^https?:$/.test(URL.parse(result.url)?.protocol ?? ""))
    .slice(0, count)
    .map((result) => ({
      title: parse(result.title).text,
      url: result.url,
      // Brave marks matches with <strong>.
      description: parse(result.description ?? "").text,
    }));
}
