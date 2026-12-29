import "server-only";

import { z } from "zod";

import { query } from "@/lib/db";
import { json } from "@/lib/documents";
import { connectGithub, type Github, githubConfig } from "@/lib/github";
import { type Mcp, withMcp } from "@/lib/mcp";
import { listRequests } from "@/lib/requests";
import { applyRules, type Change } from "@/lib/rules";
import {
  type Contact,
  fromDocument,
  fromIssue,
  fromLogin,
  fromRequest,
  type Ticket,
} from "@/lib/unified";

const SOURCE = "github";
const RECONCILIATION = "github reconciliation";
// Covers a pull's own duration, and a clock that differs from GitHub's.
const OVERLAP_MS = 5 * 60_000;

const pageSchema = z.object({
  issues: z.array(z.unknown()),
  pageInfo: z.object({
    hasNextPage: z.boolean(),
    endCursor: z.string().nullish(),
  }),
});

// Oldest change first, so an issue that changes during the pull comes again at the end.
async function changedIssues(
  mcp: Mcp,
  github: Github,
  since: string | undefined,
): Promise<Ticket[]> {
  const tickets = new Map<string, Ticket>();
  let after: string | null | undefined;
  do {
    const page = await mcp.call("list_issues", {
      owner: github.owner,
      repo: github.repo,
      ...(since && { since }),
      ...(after && { after }),
      orderBy: "UPDATED_AT",
      direction: "ASC",
      perPage: 100,
    });
    const { issues, pageInfo } = pageSchema.parse(JSON.parse(page));
    for (const issue of issues) {
      const ticket = fromIssue(issue, github);
      tickets.set(ticket.id, ticket);
    }
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (after);
  return [...tickets.values()];
}

// An older version never replaces a newer one. With a path, each new version's lag is logged.
export async function saveTickets(
  tickets: Ticket[],
  path?: "webhook" | "pull" | "missed",
): Promise<void> {
  await query(
    `WITH incoming AS (
       SELECT * FROM jsonb_to_recordset($1::text::jsonb) AS row (
         id text, source text, title text, body text, state text, assignee text,
         team text, labels jsonb, link text, "updatedAt" timestamptz, raw jsonb,
         changes jsonb
       )
     ), logged AS (
       INSERT INTO ticket_syncs (path, ticket, lag)
       SELECT $2::text, id, greatest(0, extract(epoch FROM now() - "updatedAt"))
       FROM incoming LEFT JOIN tickets USING (id)
       WHERE $2::text IS NOT NULL
         AND (tickets.updated_at IS NULL OR tickets.updated_at < "updatedAt")
     )
     INSERT INTO tickets (id, source, title, body, state, assignee, team, labels, link, updated_at, raw, changes)
     SELECT * FROM incoming
     ON CONFLICT (id) DO UPDATE SET
       title = excluded.title, body = excluded.body, state = excluded.state,
       assignee = excluded.assignee, team = excluded.team, labels = excluded.labels,
       link = excluded.link, updated_at = excluded.updated_at, raw = excluded.raw,
       changes = excluded.changes
     WHERE tickets.updated_at <= excluded.updated_at
       AND tickets.* IS DISTINCT FROM excluded.*`,
    [json(tickets.map((ticket) => applyRules("ticket", ticket))), path ?? null],
  );
}

// With a version, a ticket that has changed since is kept.
async function dropTickets(
  path: "webhook" | "gone",
  tickets: { id: string; version?: string }[],
): Promise<void> {
  await query(
    `WITH dropped AS (
       DELETE FROM tickets
       USING jsonb_to_recordset($1::text::jsonb) AS row (id text, version timestamptz)
       WHERE tickets.id = row.id
         AND (row.version IS NULL OR tickets.updated_at = row.version)
       RETURNING tickets.id
     )
     INSERT INTO ticket_syncs (path, ticket) SELECT $2, id FROM dropped`,
    [json(tickets), path],
  );
}

// `repository` is the `owner/repo` the delivery came from. Returns the ticket's id.
export async function saveDelivery(
  action: string,
  issue: unknown,
  repository: string,
): Promise<string> {
  const [owner, repo] = repository.split("/");
  const ticket = fromIssue(issue, { owner, repo });
  await (action === "deleted"
    ? dropTickets("webhook", [{ id: ticket.id }])
    : saveTickets([ticket], "webhook"));
  return ticket.id;
}

type StoredContact = Contact & { changes: Change[] };

export type ListedContact = Omit<StoredContact, "raw">;

const CONTACT_COLUMNS = "id, source, name, company, email, phone, changes";

// A company that a rule guessed gives way to one that a document names.
function withoutGuess(contact: StoredContact): StoredContact {
  const changes = contact.changes.filter(({ field }) => field !== "company");
  if (changes.length === contact.changes.length) return contact;
  return { ...contact, company: null, changes };
}

// The first sighting wins, and a later one fills only what it lacks.
export async function saveContacts(contacts: Contact[]): Promise<void> {
  const stored = await query<StoredContact>(
    `SELECT ${CONTACT_COLUMNS}, raw FROM contacts
     WHERE id IN (SELECT jsonb_array_elements_text($1::text::jsonb))`,
    [json(contacts.map(({ id }) => id))],
  );
  const merged = new Map(
    stored.map((contact) => [contact.id, withoutGuess(contact)]),
  );
  for (const contact of contacts) {
    const first = merged.get(contact.id) ?? { ...contact, changes: [] };
    merged.set(contact.id, {
      ...first,
      name: first.name ?? contact.name,
      company: first.company ?? contact.company,
      phone: first.phone ?? contact.phone,
    });
  }
  await query(
    `INSERT INTO contacts (id, source, name, company, email, phone, raw, changes)
     SELECT * FROM jsonb_to_recordset($1::text::jsonb) AS row (
       id text, source text, name text, company text, email text, phone text,
       raw jsonb, changes jsonb
     )
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name, company = excluded.company, phone = excluded.phone,
       changes = excluded.changes
     WHERE contacts.* IS DISTINCT FROM excluded.*`,
    [
      json(
        [...merged.values()].map((contact) => applyRules("contact", contact)),
      ),
    ],
  );
}

const recordPull = (source: string) =>
  query(
    `INSERT INTO ticket_pulls (source, pulled_at) VALUES ($1, now())
     ON CONFLICT (source) DO UPDATE SET pulled_at = excluded.pulled_at`,
    [source],
  );

const readIssues = (config: Github, since?: string) =>
  withMcp(
    () => connectGithub(config.token),
    (mcp) => changedIssues(mcp, config, since),
  );

// Returns how many tickets were pulled, or null when no ticketing system is connected.
export async function pullTickets(): Promise<number | null> {
  const config = githubConfig();
  if (!config) return null;
  // From the last pull, because a webhook can save a newer ticket and miss an older one.
  const pulledAt = await lastPull();
  const since =
    pulledAt && new Date(Date.parse(pulledAt) - OVERLAP_MS).toISOString();
  const tickets = await readIssues(config, since);
  // The first pull would log the age of old issues.
  await saveTickets(tickets, pulledAt ? "pull" : undefined);
  await recordPull(SOURCE);
  return tickets.length;
}

// Reads every issue, open and closed, to fix what the other paths missed.
export async function reconcileTickets(): Promise<number | null> {
  const config = githubConfig();
  if (!config) return null;
  const known = await query<{ id: string; version: string }>(
    "SELECT id, updated_at::text AS version FROM tickets WHERE source = $1",
    [SOURCE],
  );
  const tickets = await readIssues(config);
  await saveTickets(tickets, (await lastPull()) ? "missed" : undefined);
  const listed = new Set(tickets.map(({ id }) => id));
  await dropTickets(
    "gone",
    known.filter(({ id }) => !listed.has(id)),
  );
  await recordPull(RECONCILIATION);
  return tickets.length;
}

export async function mapRequests(): Promise<void> {
  await saveTickets((await listRequests()).map(fromRequest));
}

// The people on GitHub's tickets, and the documents' senders.
export async function mapContacts(): Promise<void> {
  const [people, documents] = await Promise.all([
    query<{ person: unknown }>(
      `SELECT DISTINCT person FROM tickets,
         jsonb_array_elements(raw->'assignees' || jsonb_build_array(raw->'user')) AS person
       WHERE source = $1 AND person <> 'null'`,
      [SOURCE],
    ),
    query<Parameters<typeof fromDocument>[0]>(
      "SELECT id, kind, record FROM documents ORDER BY created_at, seq",
    ),
  ]);
  await saveContacts([
    ...people.map(({ person }) => fromLogin(person)),
    ...documents.map(fromDocument).filter((contact) => contact !== undefined),
  ]);
}

export type TicketStats = {
  size: number;
  webhookLag: number | null;
  pullLag: number | null;
  reconciled: boolean;
  missed: number;
  gone: number;
};

// Over the last day, apart from the size.
export async function ticketStats(): Promise<TicketStats> {
  const [stats] = await query<TicketStats>(
    `SELECT (SELECT count(*)::int FROM tickets) AS size,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY lag) FILTER (WHERE path = 'webhook') AS "webhookLag",
       percentile_cont(0.5) WITHIN GROUP (ORDER BY lag) FILTER (WHERE path = 'pull') AS "pullLag",
       EXISTS (
         SELECT FROM ticket_pulls WHERE source = $1 AND pulled_at > now() - interval '1 day'
       ) AS reconciled,
       count(*) FILTER (WHERE path = 'missed')::int AS missed,
       count(*) FILTER (WHERE path = 'gone')::int AS gone
     FROM ticket_syncs WHERE at > now() - interval '1 day'`,
    [RECONCILIATION],
  );
  return stats;
}

const TICKET_COLUMNS =
  "id, title, state, assignee, team, labels, link, changes";

export type ListedTicket = Pick<
  Ticket,
  "id" | "title" | "state" | "assignee" | "team" | "labels" | "link"
> & { changes: Change[] };

// The last changed first.
export function listTickets(): Promise<ListedTicket[]> {
  return query(
    `SELECT ${TICKET_COLUMNS} FROM tickets ORDER BY updated_at DESC, id DESC`,
  );
}

export async function lastPull(): Promise<string | undefined> {
  const [pull] = await query<{ at: string }>(
    `SELECT to_char(pulled_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at
     FROM ticket_pulls WHERE source = $1`,
    [SOURCE],
  );
  return pull?.at;
}

export function searchTickets(words: string): Promise<ListedTicket[]> {
  return query(
    `SELECT ${TICKET_COLUMNS} FROM tickets
     WHERE to_tsvector('english', title || ' ' || body) @@ websearch_to_tsquery('english', $1)
     ORDER BY updated_at DESC`,
    [words],
  );
}

export function listContacts(): Promise<ListedContact[]> {
  return query(
    `SELECT ${CONTACT_COLUMNS} FROM contacts ORDER BY lower(name), company, id`,
  );
}

// Every word must be part of the name, company, email or phone, whose digits also match alone.
// At most 20, so a short word can't return everyone.
export function searchContacts(words: string): Promise<ListedContact[]> {
  return query(
    `SELECT ${CONTACT_COLUMNS} FROM contacts
     WHERE NOT EXISTS (
       SELECT FROM regexp_split_to_table(lower($1), '\\s+') AS word
       WHERE strpos(
         lower(concat_ws(' ', name, company, email, phone, regexp_replace(replace(phone, '(0)', ''), '[^0-9+]', '', 'g'))),
         word
       ) = 0
     )
     ORDER BY lower(name), company, id LIMIT 20`,
    [words],
  );
}

export class TicketError extends Error {}

type Filing = { number: number; link: string };

const filingAt = (link: string): Filing => ({
  number: Number(link.split("/").at(-1)),
  link,
});

const signature = (key: string) => `Filed by WorkBot (${key}).`;

export const signed = (text: string, key: string) =>
  `${text}\n\n${signature(key)}`;

const hasSignature = (text: string, key: string) =>
  text.trimEnd().endsWith(signature(key));

// Reserves the key first, so a repeated or simultaneous call can't write again.
async function writeOnce(
  github: Github,
  kind: "ticket" | "comment",
  key: string,
  find: (mcp: Mcp, since: string) => Promise<Filing | undefined>,
  write: (mcp: Mcp) => Promise<Filing>,
): Promise<Filing & { repeated: boolean }> {
  // `xmax` is 0 only in a row just inserted. `since` allows for a clock that differs from GitHub's.
  const [claim] = await query<{ isNew: boolean; since: string }>(
    `INSERT INTO filings (kind, key) VALUES ($1, $2)
     ON CONFLICT (kind, key) DO UPDATE SET attempted_at = now()
     WHERE filings.link IS NULL AND filings.attempted_at < now() - interval '5 minutes'
     RETURNING xmax = 0 AS "isNew",
       to_char((claimed_at - interval '5 minutes') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS since`,
    [kind, key],
  );
  if (!claim) {
    const [filing] = await query<Filing>(
      `SELECT number, link FROM filings
       WHERE kind = $1 AND key = $2 AND link IS NOT NULL`,
      [kind, key],
    );
    if (filing) return { ...filing, repeated: true };
    throw new TicketError(
      `A write with the key ${key} is in progress. Try again in 5 minutes with the same key.`,
    );
  }
  try {
    return await withMcp(
      () => connectGithub(github.token),
      async (mcp) => {
        const found = claim.isNew ? undefined : await find(mcp, claim.since);
        const filing = found ?? (await write(mcp));
        await query(
          "UPDATE filings SET number = $3, link = $4 WHERE kind = $1 AND key = $2",
          [kind, key, filing.number, filing.link],
        );
        return { ...filing, repeated: Boolean(found) };
      },
    );
  } catch (error) {
    // The next call takes over at once, and looks for this write first.
    await query(
      "UPDATE filings SET attempted_at = 'epoch' WHERE kind = $1 AND key = $2",
      [kind, key],
    );
    throw new TicketError(
      `GitHub didn't confirm the write: ${(error as Error).message}. Try again with the same key.`,
    );
  }
}

const createdSchema = z.object({ url: z.string() });

export function fileTicket(
  github: Github,
  { title, body, key }: { title: string; body: string; key: string },
) {
  const { owner, repo } = github;
  return writeOnce(
    github,
    "ticket",
    key,
    async (mcp, since) => {
      const tickets = await changedIssues(mcp, github, since);
      const ticket = tickets.find(({ body }) => hasSignature(body, key));
      return ticket && filingAt(ticket.link);
    },
    async (mcp) => {
      const created = await mcp.call("issue_write", {
        method: "create",
        owner,
        repo,
        title,
        body: signed(body, key),
      });
      return filingAt(createdSchema.parse(JSON.parse(created)).url);
    },
  );
}

const COMMENTS = 100;

const commentsSchema = z.array(
  z.object({ body: z.string().default(""), html_url: z.string() }),
);

export function commentOnTicket(
  github: Github,
  { number, text, key }: { number: number; text: string; key: string },
) {
  const issue = {
    owner: github.owner,
    repo: github.repo,
    issue_number: number,
  };
  return writeOnce(
    github,
    "comment",
    key,
    async (mcp) => {
      for (let page = 1; ; page++) {
        const listed = await mcp.call("issue_read", {
          method: "get_comments",
          ...issue,
          page,
          perPage: COMMENTS,
        });
        const comments = commentsSchema.parse(JSON.parse(listed));
        const comment = comments.find(({ body }) => hasSignature(body, key));
        if (comment) return { number, link: comment.html_url };
        if (comments.length < COMMENTS) return;
      }
    },
    async (mcp) => {
      const created = await mcp.call("add_issue_comment", {
        ...issue,
        body: signed(text, key),
      });
      return { number, link: createdSchema.parse(JSON.parse(created)).url };
    },
  );
}
