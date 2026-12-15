import { cookies } from "next/headers";
import { describe, expect, it, vi } from "vitest";

import { visitorId } from "@/lib/visitor";
import { VISITOR_COOKIE } from "@/proxy";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

const id = crypto.randomUUID();

describe("visitorId", () => {
  it.each([
    ["the id in the cookie", id, id],
    ["nothing without the cookie", undefined, undefined],
    ["nothing for an empty value", "", undefined],
    ["nothing for a value that isn't a UUID", "someone-else", undefined],
  ])("returns %s", async (_, value, expected) => {
    vi.mocked(cookies).mockResolvedValue({
      get: (name: string) =>
        name === VISITOR_COOKIE && value !== undefined
          ? { name, value }
          : undefined,
    } as unknown as Awaited<ReturnType<typeof cookies>>);

    expect(await visitorId()).toBe(expected);
  });
});
