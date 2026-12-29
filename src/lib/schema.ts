// Run once per process before the first query, so every statement is idempotent.
// Never edit a statement: databases that already ran it won't see the edit.
// Append each change as a new statement instead.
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
  `ALTER TABLE requests ALTER COLUMN id SET DEFAULT gen_random_uuid()`,
  `CREATE TABLE IF NOT EXISTS notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    content text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS memories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    visitor text NOT NULL,
    kind text NOT NULL,
    text text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (visitor, text)
  )`,
  `CREATE TABLE IF NOT EXISTS conversation_summaries (
    visitor text NOT NULL,
    chat text NOT NULL,
    through text NOT NULL,
    summary text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (visitor, chat)
  )`,
  `CREATE EXTENSION IF NOT EXISTS vector`,
  `CREATE TABLE IF NOT EXISTS chunks (
    path text PRIMARY KEY,
    document text NOT NULL,
    section text NOT NULL,
    content text NOT NULL,
    words tsvector NOT NULL
      GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
    embedding vector(1024)
  )`,
  `CREATE INDEX IF NOT EXISTS chunks_words_idx ON chunks USING gin (words)`,
  `CREATE TABLE IF NOT EXISTS reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seq bigint GENERATED ALWAYS AS IDENTITY,
    request_id uuid NOT NULL REFERENCES requests (id) ON DELETE CASCADE,
    report text NOT NULL,
    findings jsonb NOT NULL,
    dollars double precision NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS reports_latest_idx
    ON reports (request_id, created_at DESC, seq DESC)`,
  `CREATE TABLE IF NOT EXISTS investigations (
    request_id uuid PRIMARY KEY REFERENCES requests (id) ON DELETE CASCADE,
    run uuid NOT NULL,
    started_at timestamptz NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS recordings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seq bigint GENERATED ALWAYS AS IDENTITY,
    request_id uuid NOT NULL REFERENCES requests (id) ON DELETE CASCADE,
    name text NOT NULL,
    seconds double precision NOT NULL,
    scenes jsonb NOT NULL,
    summary text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS recordings_newest_idx
    ON recordings (request_id, created_at DESC, seq DESC)`,
  `CREATE TABLE IF NOT EXISTS documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seq bigint GENERATED ALWAYS AS IDENTITY,
    request_id uuid NOT NULL REFERENCES requests (id) ON DELETE CASCADE,
    name text NOT NULL,
    kind text NOT NULL,
    record jsonb NOT NULL,
    confidence jsonb NOT NULL,
    review jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS documents_newest_idx
    ON documents (request_id, created_at DESC, seq DESC)`,
  `CREATE TABLE IF NOT EXISTS inbox (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seq bigint GENERATED ALWAYS AS IDENTITY,
    name text NOT NULL,
    media_type text NOT NULL,
    data bytea,
    status text NOT NULL,
    kind text,
    record jsonb,
    confidence jsonb,
    review jsonb,
    error text,
    request_id uuid REFERENCES requests (id) ON DELETE SET NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    waiting_since timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS inbox_newest_idx
    ON inbox (received_at DESC, seq DESC)`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seq bigint GENERATED ALWAYS AS IDENTITY,
    recipient text NOT NULL,
    message text NOT NULL,
    link text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS notifications_newest_idx
    ON notifications (created_at DESC, seq DESC)`,
  `CREATE TABLE IF NOT EXISTS traces (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seq bigint GENERATED ALWAYS AS IDENTITY,
    created_at timestamptz NOT NULL DEFAULT now(),
    tenant text NOT NULL,
    name text NOT NULL,
    prompt text NOT NULL DEFAULT '',
    model text NOT NULL,
    input integer NOT NULL,
    output integer NOT NULL,
    cached integer NOT NULL,
    dollars double precision NOT NULL,
    ms integer NOT NULL,
    ok boolean NOT NULL,
    error text
  )`,
  `CREATE INDEX IF NOT EXISTS traces_newest_idx
    ON traces (created_at DESC, seq DESC)`,
  `CREATE TABLE IF NOT EXISTS prompts (
    name text NOT NULL,
    version integer NOT NULL,
    text text NOT NULL,
    note text NOT NULL,
    share integer NOT NULL CHECK (share BETWEEN 0 AND 100),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (name, version)
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key text PRIMARY KEY,
    hits timestamptz[] NOT NULL
  )`,
  `ALTER TABLE notifications ADD COLUMN IF NOT EXISTS topic text`,
  `ALTER TABLE traces ADD COLUMN IF NOT EXISTS stood_in_for text`,
  `CREATE TABLE IF NOT EXISTS tickets (
    id text PRIMARY KEY,
    source text NOT NULL,
    number integer NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    state text NOT NULL,
    assignee text,
    labels jsonb NOT NULL,
    link text NOT NULL,
    updated_at timestamptz NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ticket_pulls (
    source text PRIMARY KEY,
    pulled_at timestamptz NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS filings (
    kind text NOT NULL,
    key text NOT NULL,
    number integer,
    link text,
    claimed_at timestamptz NOT NULL DEFAULT now(),
    attempted_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (kind, key)
  )`,
  `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS team text`,
  `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS raw jsonb NOT NULL DEFAULT '{}'`,
  // Runs once, while `number` exists. The statements above lock the table until it ends.
  `DO $$ BEGIN
    IF EXISTS (
      SELECT FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'tickets' AND column_name = 'number'
    ) THEN
      DELETE FROM tickets older USING tickets newer
      WHERE older.number = newer.number
        AND (older.updated_at, older.id) < (newer.updated_at, newer.id);
      UPDATE tickets SET id = source || '#' || number;
      ALTER TABLE tickets DROP COLUMN number;
    END IF;
  END $$`,
  `CREATE TABLE IF NOT EXISTS contacts (
    id text PRIMARY KEY,
    source text NOT NULL,
    name text,
    company text,
    email text,
    phone text,
    raw jsonb NOT NULL
  )`,
  // `lag` is in seconds, and null for a dropped ticket.
  `CREATE TABLE IF NOT EXISTS ticket_syncs (
    path text NOT NULL,
    ticket text NOT NULL,
    lag double precision,
    at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS ticket_syncs_at_idx ON ticket_syncs (at)`,
  `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS changes jsonb NOT NULL DEFAULT '[]'`,
  `ALTER TABLE contacts ADD COLUMN IF NOT EXISTS changes jsonb NOT NULL DEFAULT '[]'`,
  `ALTER TABLE documents ADD COLUMN IF NOT EXISTS changes jsonb NOT NULL DEFAULT '[]'`,
  `CREATE TABLE IF NOT EXISTS cache_entries (
    tenant text NOT NULL,
    key text NOT NULL,
    value jsonb NOT NULL,
    fetched_at timestamptz NOT NULL,
    PRIMARY KEY (tenant, key)
  )`,
  // `age` is in seconds, and null for a miss.
  `CREATE TABLE IF NOT EXISTS cache_reads (
    outcome text NOT NULL,
    age double precision,
    at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS cache_reads_at_idx ON cache_reads (at)`,
] as const;
