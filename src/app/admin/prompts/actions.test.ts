import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveShares } from "@/app/admin/prompts/actions";
import { addVersion, promptOf, SHARE_SUM, versions } from "@/lib/prompts";
import { clearPrompts } from "@/lib/test-db";

vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  refresh: vi.fn(),
}));

const NAME = "workbot/system";

function split(first: string, second: string) {
  const data = new FormData();
  data.set("name", NAME);
  data.set("share-1", first);
  data.set("share-2", second);
  return data;
}

async function savedShares() {
  return (await versions(NAME)).map(({ share }) => share);
}

beforeEach(async () => {
  await clearPrompts();
  await promptOf(NAME, "visitor-1", "Version 1");
  await addVersion(NAME, "Version 2", "Shorter answers");
  vi.mocked(refresh).mockClear();
});

describe("saveShares", () => {
  it("returns the problem and the typed shares of a refused split", async () => {
    const state = await saveShares({ attempt: 0 }, split("60", "60"));

    expect(state).toEqual({
      problem: SHARE_SUM,
      shares: { 1: "60", 2: "60" },
      attempt: 1,
    });
    expect(await savedShares()).toEqual([100, 0]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("saves a split that adds up to 100", async () => {
    const state = await saveShares({ attempt: 0 }, split("60", "40"));

    expect(state).toEqual({ attempt: 1 });
    expect(await savedShares()).toEqual([60, 40]);
    expect(refresh).toHaveBeenCalledOnce();
  });
});
