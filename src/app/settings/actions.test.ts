import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { forgetAllMemories, forgetMemory } from "@/app/settings/actions";
import { listMemories, remember } from "@/lib/memory";
import { clearMemories } from "@/lib/test-db";
import { visitorId } from "@/lib/visitor";

vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  refresh: vi.fn(),
}));
vi.mock("@/lib/visitor", () => ({ visitorId: vi.fn() }));

const ana = crypto.randomUUID();
const ben = crypto.randomUUID();

function withId(id: string) {
  const data = new FormData();
  data.set("id", id);
  return data;
}

beforeEach(async () => {
  await clearMemories();
  await remember(ana, [
    { kind: "entity", text: "The person works in finance." },
    { kind: "preference", text: "The person likes bullets." },
  ]);
  vi.mocked(refresh).mockClear();
  vi.mocked(visitorId).mockResolvedValue(ana);
});

describe("forgetMemory", () => {
  it("forgets the memory and refreshes the page", async () => {
    const [first, second] = await listMemories(ana);

    await forgetMemory(withId(first.id));

    expect(await listMemories(ana)).toEqual([second]);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("keeps a memory that belongs to someone else", async () => {
    const [memory] = await listMemories(ana);
    vi.mocked(visitorId).mockResolvedValue(ben);

    await forgetMemory(withId(memory.id));

    expect(await listMemories(ana)).toHaveLength(2);
  });

  it("does nothing without a visitor", async () => {
    const [memory] = await listMemories(ana);
    vi.mocked(visitorId).mockResolvedValue(undefined);

    await forgetMemory(withId(memory.id));

    expect(await listMemories(ana)).toHaveLength(2);
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each(["not-a-uuid", ""])("does nothing for the id %j", async (id) => {
    await forgetMemory(withId(id));

    expect(await listMemories(ana)).toHaveLength(2);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("forgetAllMemories", () => {
  it("forgets only the visitor's memories", async () => {
    await remember(ben, [{ kind: "case", text: "The person moves offices." }]);

    await forgetAllMemories();

    expect(await listMemories(ana)).toEqual([]);
    expect(await listMemories(ben)).toHaveLength(1);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does nothing without a visitor", async () => {
    vi.mocked(visitorId).mockResolvedValue(undefined);

    await forgetAllMemories();

    expect(await listMemories(ana)).toHaveLength(2);
    expect(refresh).not.toHaveBeenCalled();
  });
});
