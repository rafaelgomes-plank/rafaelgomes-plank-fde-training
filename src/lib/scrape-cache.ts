import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

export const CACHE_DIR = ".data/scrape";
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

const cachedPage = z.object({
  // The address the page was read from, after any redirects.
  url: z.string(),
  next: z.string().optional(),
  // Warnings to repeat, such as a page that was cut.
  notes: z.array(z.string()),
  records: z.array(z.unknown()),
});

export type CachedPage = z.infer<typeof cachedPage>;

const cacheFile = z.object({ savedAt: z.number(), page: cachedPage });

export type ScrapeCache = {
  get(key: string): Promise<CachedPage | undefined>;
  set(key: string, page: CachedPage): Promise<void>;
};

// Everything that changes a page's records.
export function cacheKey(...parts: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

// One file per page. A `fresh` cache saves pages but never returns one.
export function scrapeCache({
  dir = CACHE_DIR,
  fresh = false,
}: { dir?: string; fresh?: boolean } = {}): ScrapeCache {
  const path = (key: string) => join(dir, `${key}.json`);
  return {
    async get(key) {
      if (fresh) return undefined;
      const text = await readFile(path(key), "utf8").catch(() => undefined);
      if (text === undefined) return undefined;
      const { data } = cacheFile.safeParse(parseJson(text));
      if (!data || Date.now() - data.savedAt >= MAX_AGE_MS) return undefined;
      return data.page;
    },
    async set(key, page) {
      await mkdir(dir, { recursive: true });
      // Renamed into place, so another run never reads half a file.
      const draft = path(`${key}.${randomUUID()}`);
      await writeFile(draft, JSON.stringify({ savedAt: Date.now(), page }));
      await rename(draft, path(key));
    },
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
