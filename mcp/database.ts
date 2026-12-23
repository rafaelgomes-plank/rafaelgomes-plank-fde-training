import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import postgres from "postgres";

import { getEnv } from "@/lib/env";
import { databaseServer } from "@/mcp/database";

const url = getEnv().DATABASE_URL;
if (!url?.startsWith("postgres")) {
  console.error(
    "Set DATABASE_URL to a postgres:// URL: the embedded database in .data/pg can only be opened by one process at a time.",
  );
  process.exit(1);
}

const sql = postgres(url, {
  connection: {
    default_transaction_read_only: true,
    statement_timeout: 30_000,
  },
});

// An open connection would keep the process alive after its client is gone.
process.stdin.once("end", () => void sql.end({ timeout: 1 }));

void databaseServer(async (text, params = []) => [
  ...(await sql.begin("read only", (tx) => tx.unsafe(text, params as never[]))),
]).connect(new StdioServerTransport());
