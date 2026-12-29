import { randomBytes } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { cached, cacheStats } from "@/lib/cache";
import { query } from "@/lib/db";
import { withTrace } from "@/lib/tracing";

const HOUR = 3_600_000;

const fetch = vi.fn<() => Promise<string>>();

const read = async (tenant = "ana") =>
  (await withTrace({ tenant, name: "test" }, () => cached("page", HOUR, fetch)))
    .value;

const age = (seconds: number) =>
  query(
    "UPDATE cache_entries SET fetched_at = now() - make_interval(secs => $1::float8)",
    [seconds],
  );

beforeEach(async () => {
  await query("DELETE FROM cache_entries");
  await query("DELETE FROM cache_reads");
  fetch.mockReset().mockResolvedValue("old");
});

describe("cached", () => {
  it("fetches once, then serves a stale value while it fetches the next", async () => {
    expect(await read()).toBe("old");
    fetch.mockResolvedValue("new");
    await age(600);
    expect(await read()).toBe("old");
    expect(fetch).toHaveBeenCalledTimes(1);

    await age(7200);
    expect(await read()).toBe("old");
    await vi.waitFor(async () => expect(await read()).toBe("new"));

    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("counts the day's reads and hits, and the median age served", async () => {
    expect(await cacheStats()).toEqual({ reads: 0, hits: 0, age: null });
    await read();
    for (const seconds of [10, 600, 7200]) {
      await age(seconds);
      await read();
    }
    await query(
      "INSERT INTO cache_reads (outcome, age, at) VALUES ('hit', 9000, now() - interval '25 hours')",
    );

    const stats = await cacheStats();

    expect(stats).toMatchObject({ reads: 4, hits: 2 });
    expect(stats.age).toBeCloseTo(600, -1);
  });

  it("keeps the old value when the replacement fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await read();
    await age(7200);
    fetch.mockRejectedValue(new Error("down"));

    expect(await read()).toBe("old");
    await vi.waitFor(() => expect(logged).toHaveBeenCalled());

    expect(await read()).toBe("old");
  });

  it("keeps a value whose key is too long for an index", async () => {
    // Random, because Postgres compresses a repeated text.
    const key = randomBytes(5000).toString("hex");
    const long = () =>
      withTrace({ tenant: "ana", name: "test" }, () =>
        cached(key, HOUR, fetch),
      );

    await long();
    await long();

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("saves nothing when the first fetch fails", async () => {
    fetch.mockRejectedValueOnce(new Error("down"));

    await expect(read()).rejects.toThrow("down");
    expect(await query("SELECT FROM cache_entries")).toHaveLength(0);
  });

  it("never shares a value between tenants, and keeps none without a tenant", async () => {
    await read("ana");
    fetch.mockResolvedValue("luis's");

    expect(await read("luis")).toBe("luis's");
    await cached("page", HOUR, fetch);

    expect(await query("SELECT FROM cache_entries")).toHaveLength(2);
    expect((await cacheStats()).reads).toBe(2);
  });
});
