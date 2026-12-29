import "server-only";

import { z } from "zod";

import { query } from "@/lib/db";
import { connectGithub, type Github, githubConfig } from "@/lib/github";
import { type Mcp, withMcp } from "@/lib/mcp";
import { storable } from "@/lib/reports";
import { type Contact, fromIssue, type Ticket } from "@/lib/unified";

const SOURCE = "github";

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

// Through text, since the two drivers encode a jsonb parameter differently.
const json = (rows: unknown[]) =>
  JSON.stringify(rows, (_, value) =>
    typeof value === "string" ? storable(value) : value,
  );

// An older version never replaces a newer one.
export async function saveTickets(tickets: Ticket[]): Promise<void> {
  await query(
    `INSERT INTO tickets (id, source, title, body, state, assignee, team, labels, link, updated_at, raw)
     SELECT * FROM jsonb_to_recordset($1::text::jsonb) AS row (
       id text, source text, title text, body text, state text, assignee text,
       team text, labels jsonb, link text, "updatedAt" timestamptz, raw jsonb
     )
     ON CONFLICT (id) DO UPDATE SET
       title = excluded.title, body = excluded.body, state = excluded.state,
       assignee = excluded.assignee, team = excluded.team, labels = excluded.labels,
       link = excluded.link, updated_at = excluded.updated_at, raw = excluded.raw
     WHERE tickets.updated_at <= excluded.updated_at`,
    [json(tickets)],
  );
}

// The first sighting wins, and a later one fills only what it lacks.
export async function saveContacts(contacts: Contact[]): Promise<void> {
  const merged = new Map<string, Contact>();
  for (const contact of contacts) {
    const first = merged.get(contact.id) ?? contact;
    merged.set(contact.id, {
      ...first,
      name: first.name ?? contact.name,
      company: first.company ?? contact.company,
      phone: first.phone ?? contact.phone,
    });
  }
  await query(
    `INSERT INTO contacts (id, source, name, company, email, phone, raw)
     SELECT * FROM jsonb_to_recordset($1::text::jsonb) AS row (
       id text, source text, name text, company text, email text, phone text, raw jsonb
     )
     ON CONFLICT (id) DO UPDATE SET
       name = coalesce(contacts.name, excluded.name),
       company = coalesce(contacts.company, excluded.company),
       phone = coalesce(contacts.phone, excluded.phone)`,
    [json([...merged.values()])],
  );
}

// Returns how many tickets were pulled, or null when no ticketing system is connected.
export async function syncTickets(): Promise<number | null> {
  const config = githubConfig();
  if (!config) return null;
  const [{ since }] = await query<{ since: string | null }>(
    `SELECT to_char(max(updated_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS since
     FROM tickets WHERE source = $1`,
    [SOURCE],
  );
  const tickets = await withMcp(
    () => connectGithub(config.token),
    (mcp) => changedIssues(mcp, config, since ?? undefined),
  );
  await saveTickets(tickets);
  await query(
    `INSERT INTO ticket_pulls (source, pulled_at) VALUES ($1, now())
     ON CONFLICT (source) DO UPDATE SET pulled_at = excluded.pulled_at`,
    [SOURCE],
  );
  return tickets.length;
}

const TICKET_COLUMNS = "id, title, state, assignee, team, labels, link";

export type ListedTicket = Pick<
  Ticket,
  "id" | "title" | "state" | "assignee" | "team" | "labels" | "link"
>;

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

export type ListedContact = Omit<Contact, "raw">;

// Every word must be part of the name, company, email or phone.
// At most 20, so a short word can't return everyone.
export function searchContacts(words: string): Promise<ListedContact[]> {
  return query(
    `SELECT id, source, name, company, email, phone FROM contacts
     WHERE NOT EXISTS (
       SELECT FROM regexp_split_to_table(lower($1), '\\s+') AS word
       WHERE strpos(lower(concat_ws(' ', name, company, email, phone)), word) = 0
     )
     ORDER BY name, company, id LIMIT 20`,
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
