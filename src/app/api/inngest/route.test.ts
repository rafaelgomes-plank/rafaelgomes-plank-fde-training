import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { GET } from "@/app/api/inngest/route";

describe("GET /api/inngest", () => {
  it("reports the workflow, its failure handler, the reminders, the sync, the reconciliation and the watch to the engine", async () => {
    const response = await GET(
      new NextRequest("http://localhost:3000/api/inngest"),
      { params: Promise.resolve({}) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ function_count: 6 });
  });
});
