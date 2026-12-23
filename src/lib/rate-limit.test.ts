import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import * as db from "@/lib/db";

import { allow } from "@/lib/rate-limit";
import { clearRateLimits } from "@/lib/test-db";

const HOUR = 60 * 60_000;
const RATE = { limit: 2, per: 5 * 60_000 };

async function addRow(key: string, ...hoursAgo: number[]) {
  await db.query(
    `INSERT INTO rate_limits (key, hits)
     SELECT $1, array_agg(now() - hours * interval '1 hour')
     FROM unnest($2::float[]) AS hours`,
    [key, hoursAgo],
  );
}

async function keys() {
  const rows = await db.query<{ key: string }>(
    "SELECT key FROM rate_limits ORDER BY key",
  );
  return rows.map(({ key }) => key);
}

// Opening the database takes longer than the deadline, so it happens first.
beforeAll(db.pingDatabase);
beforeEach(clearRateLimits);
afterEach(() => vi.restoreAllMocks());

describe("allow", () => {
  it("allows a call within about 500 ms when the database doesn't answer", async () => {
    vi.spyOn(db, "query").mockReturnValue(new Promise(() => {}));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const start = performance.now();

    await expect(allow("visitor", RATE)).resolves.toBe(true);

    expect(performance.now() - start).toBeGreaterThan(450);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("deletes the rows whose newest hit is over 24 hours old", async () => {
    await addRow("stale", 30, 25);
    await addRow("recent", 1);
    await addRow("old-and-recent", 30, 1);

    await allow("visitor", RATE);

    expect(await keys()).toEqual(["old-and-recent", "recent", "visitor"]);
  });

  it("counts a key again when its own row is over 24 hours old", async () => {
    await addRow("visitor", 25);

    await expect(allow("visitor", RATE)).resolves.toBe(true);
    await expect(allow("visitor", RATE)).resolves.toBe(true);
    await expect(allow("visitor", RATE)).resolves.toBe(false);
  });

  it("refuses the calls over the limit until the window passes", async () => {
    await expect(allow("visitor", RATE)).resolves.toBe(true);
    await expect(allow("visitor", RATE)).resolves.toBe(true);
    await expect(allow("visitor", RATE)).resolves.toBe(false);
    await expect(allow("other", RATE)).resolves.toBe(true);

    await db.query(
      `UPDATE rate_limits
       SET hits = ARRAY(SELECT hit - $1::float * interval '1 millisecond'
                        FROM unnest(hits) AS hit)`,
      [HOUR],
    );

    await expect(allow("visitor", RATE)).resolves.toBe(true);
  });
});
