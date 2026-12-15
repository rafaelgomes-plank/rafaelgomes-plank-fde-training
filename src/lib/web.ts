import "server-only";

import { BlockList, isIP } from "node:net";

import { HTMLElement, NodeType, parse, type Node } from "node-html-parser";
import { z } from "zod";

export class WebError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebError";
  }
}

export const MAX_BODY_BYTES = 512 * 1024;
export const MAX_PAGE_CHARS = 8000;
export const MAX_REDIRECTS = 5;
export const TIMEOUT_MS = 10_000;

// Hosts are checked as written, not what a name resolves to.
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
  // NAT64 and 6to4 embed an IPv4 address.
  ["64:ff9b::", 96],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  BLOCKED.addSubnet(address, prefix, "ipv6");
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host.endsWith(".internal")) return true;
  const version = isIP(host);
  if (version === 0) return false;
  return BLOCKED.check(host, version === 4 ? "ipv4" : "ipv6");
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
    throw new WebError(`${url.hostname} is a private or internal address`);
  }
  return url;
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
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    throw new WebError(
      `Couldn't reach ${new URL(url).host}: ${reasonOf(error)}`,
    );
  }
}

function isRedirect(status: number) {
  return status >= 300 && status < 400;
}

async function fetchChecked(
  raw: string,
  signal?: AbortSignal,
): Promise<{ response: Response; url: URL }> {
  let url = checkUrl(raw);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await request(url, { redirect: "manual" }, signal);
    if (!isRedirect(response.status)) return { response, url };
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) {
      throw new WebError(`${url.host} redirected without a location`);
    }
    url = checkUrl(new URL(location, url).href);
  }
  throw new WebError(`More than ${MAX_REDIRECTS} redirects`);
}

async function readCapped(response: Response, host: string): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  // Streaming drops a character cut in half at the cap instead of decoding it as U+FFFD.
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  try {
    while (size < MAX_BODY_BYTES) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      const room = MAX_BODY_BYTES - size;
      text += decoder.decode(value.subarray(0, room), { stream: true });
      size += value.byteLength;
    }
    return text;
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

export function extractText(html: string): string {
  // The parser keeps these as text.
  const markup = html.replace(/<!doctype[^>]*>|<\?xml[^>]*>/gi, "");
  const root = parse(markup, { comment: false });
  for (const element of root.querySelectorAll(DROPPED)) element.remove();
  const parts: string[] = [];
  collectText(root, parts);
  const lines = parts
    .join("")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return cap(lines.join("\n"));
}

const TEXT_TYPE = /^(text\/|application\/(json|xml|xhtml\+xml))/;

// `url` is the address the page was read from, after any redirects.
export type WebPage = { url: string; text: string };

export async function readPage(
  url: string,
  signal?: AbortSignal,
): Promise<WebPage> {
  const { response, url: final } = await fetchChecked(url, signal);
  if (!response.ok) {
    await response.body?.cancel();
    throw new WebError(`${final.host} answered HTTP ${response.status}`);
  }
  const type = response.headers.get("content-type") ?? "text/html";
  if (!TEXT_TYPE.test(type)) {
    await response.body?.cancel();
    throw new WebError(`Can't read ${type.split(";")[0]} content`);
  }
  const body = await readCapped(response, final.host);
  const text = /html/.test(type) ? extractText(body) : cap(body.trim());
  return { url: final.href, text };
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
  return (parsed.data.web?.results ?? []).slice(0, count).map((result) => ({
    title: parse(result.title).text,
    url: result.url,
    // Brave marks matches with <strong>.
    description: parse(result.description ?? "").text,
  }));
}
