import "server-only";

import { z } from "zod";

import {
  checkPublic,
  type FetchedPage,
  isText,
  MAX_BODY_BYTES,
  USER_AGENT,
  WebError,
} from "@/lib/web";

export const FIRECRAWL_URL = "https://api.firecrawl.dev/v2/scrape";

// Firecrawl gives up first, so its own error comes back.
const PAGE_TIMEOUT_MS = 45_000;
const TIMEOUT_MS = 60_000;

// Firecrawl itself failed, so the page may still be readable without it.
export class FirecrawlError extends Error {
  constructor(
    message: string,
    // True when it didn't answer at all, so asking again would only wait again.
    readonly unreachable = false,
  ) {
    super(message);
    this.name = "FirecrawlError";
  }
}

const replySchema = z.object({
  success: z.literal(true),
  data: z.object({
    rawHtml: z.string(),
    metadata: z.object({
      // The address after any redirects.
      url: z.string(),
      statusCode: z.number(),
      contentType: z.string().optional(),
    }),
  }),
});

async function post(
  url: string,
  key: string,
  signal?: AbortSignal,
): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    return await fetch(FIRECRAWL_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url,
        // The other formats lose <link rel="next">, which is in the head.
        formats: ["rawHtml"],
        onlyMainContent: false,
        headers: { "User-Agent": USER_AGENT },
        // The default retries through other proxies when a site refuses us.
        proxy: "basic",
        maxAge: 0,
        skipTlsVerification: false,
        timeout: PAGE_TIMEOUT_MS,
      }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    throw new FirecrawlError(
      `Couldn't reach Firecrawl: ${(error as Error).message}`,
      true,
    );
  }
}

async function refusal(response: Response): Promise<FirecrawlError> {
  const body = await response.json().catch(() => undefined);
  const { data } = z.object({ error: z.string() }).safeParse(body);
  const reason = data ? `: ${data.error.slice(0, 300)}` : "";
  return new FirecrawlError(
    `Firecrawl answered HTTP ${response.status}${reason}`,
  );
}

// The page after its JavaScript ran. Firecrawl follows redirects on its own
// servers, so only the first and final address can be checked here.
export async function fetchRendered(
  address: string,
  key: string,
  signal?: AbortSignal,
): Promise<FetchedPage> {
  const { href } = await checkPublic(address);
  const response = await post(href, key, signal);
  if (!response.ok) throw await refusal(response);
  const parsed = replySchema.safeParse(
    await response.json().catch(() => undefined),
  );
  if (!parsed.success) {
    throw new FirecrawlError("Firecrawl sent an unexpected reply");
  }
  const { rawHtml, metadata } = parsed.data.data;
  const final = await checkPublic(metadata.url);
  if (metadata.statusCode >= 400) {
    throw new WebError(
      `${final.host} answered HTTP ${metadata.statusCode}`,
      metadata.statusCode,
    );
  }
  const type = metadata.contentType ?? "text/html";
  if (!isText(type)) {
    throw new WebError(`The page from ${final.host} isn't text`);
  }
  return {
    url: final.href,
    html: rawHtml.slice(0, MAX_BODY_BYTES),
    type,
    cut: rawHtml.length > MAX_BODY_BYTES,
  };
}
