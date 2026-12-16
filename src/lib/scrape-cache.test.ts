import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cacheKey, MAX_AGE_MS, scrapeCache } from "@/lib/scrape-cache";

const page = {
  url: "https://example.com/",
  next: "https://example.com/2",
  notes: [],
  records: [{ name: "Ana" }],
};
const key = cacheKey("https://example.com/");

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "scrape-cache-"));
});

afterEach(async () => {
  vi.useRealTimers();
  await rm(dir, { recursive: true });
});

describe("scrapeCache", () => {
  it("returns a saved page, in another run too", async () => {
    await scrapeCache({ dir }).set(key, page);

    expect(await scrapeCache({ dir }).get(key)).toEqual(page);
    expect(await readdir(dir)).toEqual([`${key}.json`]);
  });

  it("returns nothing for a page it never saw", async () => {
    expect(await scrapeCache({ dir }).get(key)).toBeUndefined();
  });

  it("forgets a page after 24 hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const cache = scrapeCache({ dir });
    await cache.set(key, page);

    vi.setSystemTime(Date.now() + MAX_AGE_MS - 1);
    expect(await cache.get(key)).toEqual(page);
    vi.setSystemTime(Date.now() + 1);
    expect(await cache.get(key)).toBeUndefined();
  });

  it("saves but doesn't return pages when it is fresh", async () => {
    const fresh = scrapeCache({ dir, fresh: true });
    await fresh.set(key, page);

    expect(await fresh.get(key)).toBeUndefined();
    expect(await scrapeCache({ dir }).get(key)).toEqual(page);
  });

  it("ignores a damaged file", async () => {
    await writeFile(join(dir, `${key}.json`), '{"savedAt":');

    expect(await scrapeCache({ dir }).get(key)).toBeUndefined();
  });
});

describe("cacheKey", () => {
  it("changes with each part", () => {
    expect(cacheKey("a", 1)).not.toBe(cacheKey("a", 2));
    expect(cacheKey("a", 1)).toBe(cacheKey("a", 1));
  });
});
