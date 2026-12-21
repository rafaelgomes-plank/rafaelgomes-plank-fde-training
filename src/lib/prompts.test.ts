import { beforeEach, describe, expect, it, vi } from "vitest";

import * as db from "@/lib/db";

import {
  addVersion,
  promptOf,
  SEED_NOTE,
  setShares,
  SHARE_SUM,
  VERSION_CONFLICT,
  versions,
} from "@/lib/prompts";
import { clearPrompts } from "@/lib/test-db";

const NAME = "workbot/system";
const tenants = Array.from({ length: 200 }, (_, i) => `visitor-${i}`);

async function versionsOf(name = NAME) {
  return (await versions(name)).map(({ version, text, note, share }) => ({
    version,
    text,
    note,
    share,
  }));
}

beforeEach(clearPrompts);

describe("promptOf", () => {
  it("seeds version 1 from the code with share 100", async () => {
    const chosen = await promptOf(NAME, "visitor-1", "Seed text");

    expect(chosen).toEqual({
      version: 1,
      text: "Seed text",
      label: "workbot/system@1",
    });
    expect(await versionsOf()).toEqual([
      { version: 1, text: "Seed text", note: SEED_NOTE, share: 100 },
    ]);
  });

  it("seeds only once when 2 first requests arrive at once", async () => {
    await Promise.all([
      promptOf(NAME, "visitor-1", "First"),
      promptOf(NAME, "visitor-2", "Second"),
    ]);

    expect(await versionsOf()).toHaveLength(1);
  });

  it("gives a new version no traffic", async () => {
    await promptOf(NAME, "visitor-0", "Version 1");
    await addVersion(NAME, "Version 2", "Shorter answers");

    const chosen = await Promise.all(
      tenants.map((tenant) => promptOf(NAME, tenant, "Version 1")),
    );

    expect((await versionsOf()).map(({ share }) => share)).toEqual([100, 0]);
    expect(new Set(chosen.map(({ version }) => version))).toEqual(new Set([1]));
  });

  it("splits 200 tenants 50/50 with more than 60 on each version", async () => {
    await promptOf(NAME, "visitor-0", "Version 1");
    await addVersion(NAME, "Version 2", "Shorter answers");
    await setShares(NAME, { 1: 50, 2: 50 });

    const chosen = await Promise.all(
      tenants.map((tenant) => promptOf(NAME, tenant, "Version 1")),
    );
    const counts = Map.groupBy(chosen, ({ version }) => version);

    expect(counts.get(1)?.length).toBeGreaterThan(60);
    expect(counts.get(2)?.length).toBeGreaterThan(60);
  });

  it("gives the same tenant the same version", async () => {
    await promptOf(NAME, "visitor-0", "Version 1");
    await addVersion(NAME, "Version 2", "Shorter answers");
    await setShares(NAME, { 1: 50, 2: 50 });

    const first = await Promise.all(
      tenants.map((tenant) => promptOf(NAME, tenant, "Version 1")),
    );
    const again = await Promise.all(
      tenants.map((tenant) => promptOf(NAME, tenant, "Version 1")),
    );

    expect(again).toEqual(first);
  });
});

describe("setShares", () => {
  it("saves nothing when the shares don't add up to 100", async () => {
    await promptOf(NAME, "visitor-0", "Version 1");
    await addVersion(NAME, "Version 2", "Shorter answers");

    const saved = await setShares(NAME, { 1: 50, 2: 40 });

    expect(saved).toEqual({ ok: false, problem: SHARE_SUM });
    expect((await versionsOf()).map(({ share }) => share)).toEqual([100, 0]);
  });
});

describe("addVersion", () => {
  it("asks to try again when another version took the same number", async () => {
    await promptOf(NAME, "visitor-0", "Version 1");
    const duplicate = Object.assign(new Error("duplicate key"), {
      code: "23505",
    });
    vi.spyOn(db, "query").mockRejectedValueOnce(duplicate);

    const saved = await addVersion(NAME, "Version 2", "Shorter answers");
    vi.restoreAllMocks();

    expect(saved).toEqual({ ok: false, problem: VERSION_CONFLICT });
  });
});
