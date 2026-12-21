import { cookies } from "next/headers";
import { vi } from "vitest";

import { VISITOR_COOKIE } from "@/proxy";

export const VISITOR = "7f6d3a52-1c4e-4b8a-9f0e-2d5c8b1a6e93";

// Needs vi.mock("next/headers", () => ({ cookies: vi.fn() })) in the test file.
export function withVisitor(id: string | null = VISITOR) {
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) =>
      name === VISITOR_COOKIE && id ? { name, value: id } : undefined,
  } as unknown as Awaited<ReturnType<typeof cookies>>);
}
