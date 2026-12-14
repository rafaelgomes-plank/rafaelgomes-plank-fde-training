import { describe, expect, it } from "vitest";

import { formatRequestDate } from "@/lib/format-date";

describe("formatRequestDate", () => {
  it("formats in UTC whatever the server's time zone", () => {
    expect(formatRequestDate("2026-12-31T23:59:00.000Z")).toBe(
      "Dec 31, 2026, 11:59 PM UTC",
    );
  });
});
