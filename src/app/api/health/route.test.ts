import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/health/route";
import { HealthResponseSchema } from "@/app/api/health/types";
import { closeDatabase } from "@/lib/db";

vi.mock("next/server", () => ({ connection: vi.fn() }));

beforeEach(async () => {
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "abc1234def5678");
  await closeDatabase();
});

afterEach(async () => {
  await closeDatabase();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/health", () => {
  it("returns 200 with status ok and the commit when the database answers", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(HealthResponseSchema.parse(await response.json())).toEqual({
      status: "ok",
      commit: "abc1234",
    });
  });

  it("returns 503 with status error and logs the cause when the database is unreachable", async () => {
    const secret = "mysql://user:secret@db.internal/workbot";
    vi.stubEnv("DATABASE_URL", secret);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET();

    expect(response.status).toBe(503);
    const text = await response.text();
    expect(HealthResponseSchema.parse(JSON.parse(text))).toEqual({
      status: "error",
      commit: "abc1234",
    });
    expect(text).not.toContain("DATABASE_URL");
    expect(text).not.toContain("secret");
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "Health check: the database is unreachable (Error: DATABASE_URL must be a postgres:// URL or memory://).",
    );
  });
});
