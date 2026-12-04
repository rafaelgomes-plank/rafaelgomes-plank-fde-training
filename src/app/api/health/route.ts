import { connection } from "next/server";

import { getConfig } from "@/lib/config";

export async function GET() {
  // Wait for a request so the commit comes from the running server, not the build.
  await connection();
  return Response.json({ status: "ok", commit: getConfig().commit });
}
