import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { extract } from "@/lib/extract";

import { main } from "./extract-eval";

vi.mock("@/lib/extract", async (actual) => ({
  ...(await actual<typeof import("@/lib/extract")>()),
  extract: vi.fn(),
  extractionModel: () => "test-model",
}));

vi.mock("@/lib/extract-eval", async (actual) => ({
  ...(await actual<typeof import("@/lib/extract-eval")>()),
  readLabels: async () => ({
    "one.txt": { kind: "email", expected: { sender: "Dana" } },
    "two.txt": { kind: "email", expected: { sender: "Sam" } },
  }),
  openRenderer: async () => ({ close: async () => {} }),
  evalSource: async () => ({ type: "text", text: "", origin: "test" }),
}));

const WRONG = {
  data: { sender: "nobody" },
  confidence: {},
  review: [],
  attempts: 1,
  cut: false,
};

describe("pnpm extract:eval", () => {
  let printed: string[];

  beforeEach(() => {
    printed = [];
    vi.spyOn(console, "log").mockImplementation((text: string) => {
      printed.push(text);
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(extract).mockResolvedValue(WRONG);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it("exits with code 1 when a document fails to extract", async () => {
    vi.mocked(extract).mockRejectedValueOnce(new Error("no answer"));

    await main();

    expect(printed.join("\n")).toContain("failed: no answer");
    expect(process.exitCode).toBe(1);
  });

  it("leaves the exit code unset when fields are only wrong", async () => {
    await main();

    expect(printed.join("\n")).toContain("0 of 2 fields right");
    expect(process.exitCode).toBeUndefined();
  });
});
