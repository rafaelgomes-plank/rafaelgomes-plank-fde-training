import "server-only";

import { query } from "@/lib/db";

export type PromptVersion = {
  name: string;
  version: number;
  text: string;
  note: string;
  share: number;
  createdAt: Date;
};

export type ChosenPrompt = {
  version: number;
  text: string;
  // How traces name it, such as workbot/system@2.
  label: string;
};

export type Saved = { ok: true } | { ok: false; problem: string };

// The web chat's system prompt.
export const CHAT_PROMPT = "workbot/system";

export const MAX_TEXT = 20_000;
export const MAX_NOTE = 200;
export const SEED_NOTE = "Seeded from the code";

export const SHARE_RANGE = "Shares must be whole numbers from 0 to 100.";
export const SHARE_SUM = "Shares must add up to 100.";
export const UNKNOWN_VERSION = "Shares can name only existing versions.";
export const VERSION_REQUIRED = "Text and note are both required.";
export const VERSION_TOO_LONG = `Text can be up to ${MAX_TEXT.toLocaleString("en-US")} characters and the note up to ${MAX_NOTE}.`;
export const NO_PROMPTS =
  "No prompts yet. The chat's prompt appears after its first reply.";
export const VERSION_CONFLICT =
  "Another version was added at the same time. Try again.";
export const NO_PROMPT = "There is no prompt with that name.";

type Row = {
  name: string;
  version: number;
  text: string;
  note: string;
  share: number;
  created_at: Date;
};

const COLUMNS = "name, version, text, note, share, created_at";

function toVersion(row: Row): PromptVersion {
  return {
    name: row.name,
    version: row.version,
    text: row.text,
    note: row.note,
    share: row.share,
    createdAt: new Date(row.created_at),
  };
}

export async function versions(name: string): Promise<PromptVersion[]> {
  const rows = await query<Row>(
    `SELECT ${COLUMNS} FROM prompts WHERE name = $1 ORDER BY version`,
    [name],
  );
  return rows.map(toVersion);
}

// Every prompt with its versions, by name.
export async function allPrompts(): Promise<PromptVersion[][]> {
  const rows = await query<Row>(
    `SELECT ${COLUMNS} FROM prompts ORDER BY name, version`,
  );
  const byName = Map.groupBy(rows.map(toVersion), ({ name }) => name);
  return [...byName.values()];
}

function versionProblem(text: string, note: string): string | undefined {
  if (!text.trim() || !note.trim()) return VERSION_REQUIRED;
  if (text.length > MAX_TEXT || note.length > MAX_NOTE) return VERSION_TOO_LONG;
}

// The next version number, with no traffic until a split gives it some.
export async function addVersion(
  name: string,
  text: string,
  note: string,
): Promise<Saved> {
  const problem = versionProblem(text, note);
  if (problem) return { ok: false, problem };
  try {
    const rows = await query(
      `INSERT INTO prompts (name, version, text, note, share)
       SELECT $1, max(version) + 1, $2, $3, 0 FROM prompts WHERE name = $1
       HAVING count(*) > 0
       RETURNING version`,
      [name, text, note.trim()],
    );
    if (rows.length === 0) return { ok: false, problem: NO_PROMPT };
    return { ok: true };
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    return { ok: false, problem: VERSION_CONFLICT };
  }
}

// Two adds at once read the same max(version); the primary key refuses one.
function isDuplicateKey(error: unknown): boolean {
  return (error as { code?: unknown })?.code === "23505";
}

function splitProblem(
  shares: Record<number, number>,
  existing: number[],
): string | undefined {
  const entries = Object.entries(shares);
  const inRange = (share: number) =>
    Number.isInteger(share) && share >= 0 && share <= 100;
  if (!entries.every(([, share]) => inRange(share))) return SHARE_RANGE;
  if (!entries.every(([version]) => existing.includes(Number(version)))) {
    return UNKNOWN_VERSION;
  }
  const total = entries.reduce((sum, [, share]) => sum + share, 0);
  if (total !== 100) return SHARE_SUM;
}

// Versions the split leaves out get share 0. One statement, so the shares
// never pass through a state that doesn't add up to 100.
export async function setShares(
  name: string,
  shares: Record<number, number>,
): Promise<Saved> {
  const existing = (await versions(name)).map(({ version }) => version);
  if (existing.length === 0) return { ok: false, problem: NO_PROMPT };
  const problem = splitProblem(shares, existing);
  if (problem) return { ok: false, problem };
  // Through text, since the two drivers encode a jsonb parameter differently.
  await query(
    `UPDATE prompts
     SET share = coalesce(($2::text::jsonb ->> version::text)::int, 0)
     WHERE name = $1`,
    [name, JSON.stringify(shares)],
  );
  return { ok: true };
}

// 32-bit FNV-1a over the UTF-8 bytes.
export function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(value)) {
    hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  }
  return hash;
}

export function bucketOf(tenant: string): number {
  return fnv1a(tenant) % 100;
}

// Walks the versions' cumulative shares, so each owns a range of buckets.
function pick(live: PromptVersion[], bucket: number): PromptVersion {
  let end = 0;
  for (const version of live) {
    end += version.share;
    if (bucket < end) return version;
  }
  return live[live.length - 1];
}

// Only versions with traffic, since a long history of texts can't be picked.
async function liveVersions(name: string): Promise<PromptVersion[]> {
  const rows = await query<Row>(
    `SELECT ${COLUMNS} FROM prompts WHERE name = $1 AND share > 0
     ORDER BY version`,
    [name],
  );
  return rows.map(toVersion);
}

async function seed(name: string, text: string) {
  // Two first requests at once both try; the primary key keeps one.
  await query(
    `INSERT INTO prompts (name, version, text, note, share)
     VALUES ($1, 1, $2, $3, 100) ON CONFLICT DO NOTHING`,
    [name, text, SEED_NOTE],
  );
}

async function liveOrSeeded(
  name: string,
  seedText: string,
): Promise<PromptVersion[]> {
  let live = await liveVersions(name);
  if (live.length === 0) {
    await seed(name, seedText);
    live = await liveVersions(name);
  }
  if (live.length === 0) throw new Error(`${name} has no version with traffic`);
  return live;
}

// The same tenant gets the same version while the split is unchanged.
export async function promptOf(
  name: string,
  tenant: string,
  seedText: string,
): Promise<ChosenPrompt> {
  const live = await liveOrSeeded(name, seedText);
  return chosen(pick(live, bucketOf(tenant)));
}

function chosen({ name, version, text }: PromptVersion): ChosenPrompt {
  return { version, text, label: `${name}@${version}` };
}

export async function promptVersion(
  name: string,
  version: number,
): Promise<ChosenPrompt | undefined> {
  const found = (await versions(name)).find((v) => v.version === version);
  return found && chosen(found);
}

// The version with the largest share, the newer one on a tie.
export async function leadingPrompt(
  name: string,
  seedText: string,
): Promise<ChosenPrompt> {
  const live = await liveOrSeeded(name, seedText);
  return chosen(live.reduce((a, b) => (b.share >= a.share ? b : a)));
}

// Without the database, the caller still gets the seed, with no version.
export async function livePrompt(
  name: string,
  tenant: string,
  seedText: string,
): Promise<{ text: string; label?: string }> {
  try {
    return await promptOf(name, tenant, seedText);
  } catch (error) {
    console.error(
      `Couldn't read the prompt ${name}: ${(error as Error).message}`,
    );
    return { text: seedText };
  }
}
