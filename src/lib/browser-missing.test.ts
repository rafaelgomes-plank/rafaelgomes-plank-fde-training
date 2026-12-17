import { expect, it, vi } from "vitest";

import { startProxy } from "@/lib/web";

vi.mock("playwright-core", () => {
  throw new Error("Cannot find module");
});
vi.mock("@/lib/web", async (original) => ({
  ...(await original<typeof import("@/lib/web")>()),
  startProxy: vi.fn(),
}));

it("loads the investigation code without playwright-core, and fails only when a browser starts", async () => {
  await expect(import("@/lib/request-investigation")).resolves.toBeDefined();

  const { chromeBrowser } = await import("@/lib/browser-agent");
  await expect(chromeBrowser(vi.fn())).rejects.toThrow();
  expect(startProxy).not.toHaveBeenCalled();
});
