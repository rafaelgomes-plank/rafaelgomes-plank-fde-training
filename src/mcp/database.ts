import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

type Query = (
  text: string,
  params?: readonly unknown[],
) => Promise<Record<string, unknown>[]>;

const MAX_ROWS = 100;

const TABLES_SQL = `SELECT table_name AS name FROM information_schema.tables
  WHERE table_schema = 'public' ORDER BY 1`;

const COLUMNS_SQL = `SELECT table_name AS "table", column_name AS "column", data_type AS type,
  is_nullable = 'YES' AS nullable, column_default AS "default" FROM information_schema.columns
  WHERE table_schema = 'public' AND ($1::text IS NULL OR table_name = $1)
  ORDER BY table_name, ordinal_position`;

const CONSTRAINTS_SQL = `SELECT conrelid::regclass::text AS "table", conname AS name,
  pg_get_constraintdef(oid) AS definition FROM pg_constraint
  WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2`;

function text(value: unknown, isError = false) {
  const json = typeof value === "string" ? value : JSON.stringify(value);
  return { isError, content: [{ type: "text" as const, text: json }] };
}

async function run(work: () => Promise<unknown>) {
  try {
    return text(await work());
  } catch (error) {
    return text(error instanceof Error ? error.message : String(error), true);
  }
}

export function databaseServer(query: Query) {
  const tables = async () =>
    (await query(TABLES_SQL)).map((r) => String(r.name));

  const server = new McpServer({ name: "database", version: "1.0.0" });

  server.registerTool(
    "query",
    {
      description: `Runs one SELECT statement and returns up to ${MAX_ROWS} rows.`,
      inputSchema: { sql: z.string() },
    },
    ({ sql }) =>
      run(async () => {
        const select = sql.trim().replace(/;$/, "");
        if (!/^select\b/i.test(select) || select.includes(";")) {
          throw new Error("Only one SELECT statement is allowed.");
        }
        const rows = await query(
          `SELECT * FROM (\n${select}\n) AS q LIMIT ${MAX_ROWS + 1}`,
        );
        return {
          rows: rows.slice(0, MAX_ROWS),
          truncated: rows.length > MAX_ROWS,
        };
      }),
  );

  server.registerTool(
    "schema",
    { description: "Lists the columns and constraints of every table." },
    () =>
      run(async () => ({
        columns: await query(COLUMNS_SQL, [null]),
        constraints: await query(CONSTRAINTS_SQL),
      })),
  );

  server.registerTool(
    "describe-table",
    {
      description: "Returns a table's columns, row count and 5 sample rows.",
      inputSchema: { table: z.string() },
    },
    ({ table }) =>
      run(async () => {
        const name = (await tables()).find((t) => t === table);
        if (!name) {
          throw new Error(`Unknown table: ${table}`);
        }
        const [{ count }] = await query(
          `SELECT count(*)::int AS count FROM "${name}"`,
        );
        return {
          columns: await query(COLUMNS_SQL, [name]),
          rowCount: count,
          sampleRows: await query(`SELECT * FROM "${name}" LIMIT 5`),
        };
      }),
  );

  server.registerResource(
    "tables",
    "db://tables",
    { mimeType: "application/json" },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          text: JSON.stringify(await tables()),
        },
      ],
    }),
  );

  return server;
}
