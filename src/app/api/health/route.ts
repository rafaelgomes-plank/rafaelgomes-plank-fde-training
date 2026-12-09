import { connection } from "next/server";

import type { HealthResponse } from "@/app/api/health/types";
import { getConfig } from "@/lib/config";
import { pingDatabase } from "@/lib/db";

export async function GET() {
  // Wait for a request so the commit comes from the running server, not the build.
  await connection();
  const { commit } = getConfig();

  try {
    await pingDatabase();
  } catch (error) {
    const reason =
      error instanceof Error ? `${error.name}: ${error.message}` : "unknown";
    console.error(`Health check: the database is unreachable (${reason}).`);
    return Response.json({ status: "error", commit } satisfies HealthResponse, {
      status: 503,
    });
  }

  return Response.json({ status: "ok", commit } satisfies HealthResponse);
}
