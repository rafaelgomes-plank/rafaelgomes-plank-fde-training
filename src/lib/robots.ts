import "server-only";

import robotsParser from "robots-parser";

import { fetchPage, USER_AGENT, WebError } from "@/lib/web";

export const DEFAULT_DELAY_MS = 1000;
export const MAX_DELAY_MS = 30_000;

export type SiteRules = {
  allows(url: string): boolean;
  // How long to wait between two pages.
  delayMs: number;
};

const NO_RULES: SiteRules = { allows: () => true, delayMs: DEFAULT_DELAY_MS };

function delayOf(seconds: number | undefined): number {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return DEFAULT_DELAY_MS;
  }
  return Math.min(seconds * 1000, MAX_DELAY_MS);
}

// RFC 9309: a missing robots.txt allows everything, and one that can't be read
// refuses the whole site.
export async function siteRules(
  origin: string,
  signal?: AbortSignal,
): Promise<SiteRules> {
  const address = `${origin}/robots.txt`;
  let text: string;
  try {
    text = (await fetchPage(address, signal)).html;
  } catch (error) {
    if (!(error instanceof WebError)) throw error;
    const { status = 0 } = error;
    if (status >= 400 && status < 500) return NO_RULES;
    throw new WebError(
      `${address} couldn't be read, so the site isn't scraped: ${error.message}`,
    );
  }
  const robots = robotsParser(address, text);
  return {
    allows: (url) => robots.isAllowed(url, USER_AGENT) !== false,
    delayMs: delayOf(robots.getCrawlDelay(USER_AGENT)),
  };
}
