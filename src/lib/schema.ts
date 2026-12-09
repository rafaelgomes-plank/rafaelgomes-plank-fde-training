// Run once per process before the first query, so every statement is idempotent.
// `seq` breaks ties between requests created in the same millisecond.
export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS requests (
    id uuid PRIMARY KEY,
    seq bigint GENERATED ALWAYS AS IDENTITY,
    title text NOT NULL,
    details text NOT NULL,
    team text NOT NULL,
    priority text NOT NULL,
    status text NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS requests_newest_idx
    ON requests (created_at DESC, seq DESC)`,
] as const;
