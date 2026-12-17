import { chromium } from "playwright-core";
import { beforeEach, expect, it, vi } from "vitest";

import { chromeBrowser } from "@/lib/browser-agent";
import { startProxy } from "@/lib/web";

vi.mock("playwright-core", () => ({ chromium: { launch: vi.fn() } }));
vi.mock("@/lib/web", () => ({ startProxy: vi.fn() }));

const closeProxy = vi.fn();
const check = vi.fn();

beforeEach(() => {
  closeProxy.mockReset();
  vi.mocked(startProxy).mockResolvedValue({
    address: "127.0.0.1:1",
    close: closeProxy,
  });
});

it("closes the proxy when Chrome doesn't start", async () => {
  vi.mocked(chromium.launch).mockRejectedValue(new Error("Chrome is missing"));

  await expect(chromeBrowser(check)).rejects.toThrow("Chrome is missing");
  expect(closeProxy).toHaveBeenCalledOnce();
});

it("has an empty address once Chrome is closed", async () => {
  let pages = [{ url: () => "https://example.com/" }];
  const context = {
    route: vi.fn(),
    newPage: vi.fn(),
    pages: () => pages,
  };
  const close = vi.fn(async () => {
    pages = [];
  });
  vi.mocked(chromium.launch).mockResolvedValue({
    newContext: async () => context,
    close,
  } as never);

  const browser = await chromeBrowser(check);
  expect(browser.url()).toBe("https://example.com/");
  await browser.close();

  expect(browser.url()).toBe("");
  expect(closeProxy).toHaveBeenCalledOnce();
});
