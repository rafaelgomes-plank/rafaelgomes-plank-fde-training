import "server-only";

import { z } from "zod";

import { query } from "@/lib/db";
import { connectGithub, type Github, githubConfig } from "@/lib/github";
import { type Mcp, withMcp } from "@/lib/mcp";
import { storable } from "@/lib/reports";

const SOURCE = "github";

const text = z.string().transform(storable);

const pageSchema = z.object({
  issues: z.array(
    z.object({
      number: z.number(),
      title: text,
      body: text.default(""),
      state: z.string().toLowerCase(),
      assignees: z.array(z.string()),
      labels: z.array(z.string()).default([]),
      updated_at: z.string(),
    }),
  ),
  pageInfo: z.object({
    hasNextPage: z.boolean(),
    endCursor: z.string().nullish(),
  }),
});

type Issue = z.infer<typeof pageSchema>["issues"][number];

// Without a number, what every id in the repository starts with.
const ticketId = ({ owner, repo }: Github, number: number | "" = "") =>
  `${owner}/${repo}#${number}`;

const issueLink = ({ owner, repo }: Github, number: number) =>
  `https://github.com/${owner}/${repo}/issues/${number}`;

// Oldest change first, so an issue that changes during the pull comes again at the end.
async function changedIssues(
  mcp: Mcp,
  { owner, repo }: Github,
  since: string | undefined,
): Promise<Issue[]> {
  const issues = new Map<number, Issue>();
  let after: string | null | undefined;
  do {
    const page = await mcp.call("list_issues", {
      owner,
      repo,
      ...(since && { since }),
      ...(after && { after }),
      orderBy: "UPDATED_AT",
      direction: "ASC",
      perPage: 100,
    });
    const { issues: found, pageInfo } = pageSchema.parse(JSON.parse(page));
    for (const issue of found) issues.set(issue.number, issue);
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (after);
  return [...issues.values()];
}

// Returns how many tickets were pulled, or null when no ticketing system is connected.
export async function syncTickets(): Promise<number | null> {
  const config = githubConfig();
  if (!config) return null;
  const [{ since }] = await query<{ since: string | null }>(
    `SELECT to_char(max(updated_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS since
     FROM tickets WHERE starts_with(id, $1)`,
    [ticketId(config)],
  );
  const issues = await withMcp(
    () => connectGithub(config.token),
    (mcp) => changedIssues(mcp, config, since ?? undefined),
  );
  const rows = issues.map(({ assignees, ...issue }) => ({
    ...issue,
    id: ticketId(config, issue.number),
    source: SOURCE,
    assignee: assignees[0],
    link: issueLink(config, issue.number),
  }));
  // One statement, so the time changes only with the copy. An overlapping older pull can't undo a newer one.
  await query(
    `WITH pull AS (
       INSERT INTO ticket_pulls (source, pulled_at) VALUES ($2, now())
       ON CONFLICT (source) DO UPDATE SET pulled_at = excluded.pulled_at
     )
     INSERT INTO tickets (id, source, number, title, body, state, assignee, labels, link, updated_at)
     SELECT * FROM jsonb_to_recordset($1::text::jsonb) AS row (
       id text, source text, number integer, title text, body text, state text,
       assignee text, labels jsonb, link text, updated_at timestamptz
     )
     ON CONFLICT (id) DO UPDATE SET
       title = excluded.title, body = excluded.body, state = excluded.state,
       assignee = excluded.assignee, labels = excluded.labels, updated_at = excluded.updated_at
     WHERE tickets.updated_at <= excluded.updated_at`,
    [JSON.stringify(rows), SOURCE],
  );
  return rows.length;
}

export type Ticket = {
  id: string;
  title: string;
  state: string;
  assignee: string | null;
  labels: string[];
  link: string;
};

// The last changed first.
export function listTickets(): Promise<Ticket[]> {
  return query<Ticket>(
    `SELECT id, title, state, assignee, labels, link
     FROM tickets ORDER BY updated_at DESC, number DESC`,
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

export function searchTickets(
  github: Github,
  words: string,
): Promise<{ number: number; title: string; state: string; link: string }[]> {
  return query(
    `SELECT number, title, state, link FROM tickets
     WHERE starts_with(id, $1)
       AND to_tsvector('english', title || ' ' || body) @@ websearch_to_tsquery('english', $2)
     ORDER BY updated_at DESC`,
    [ticketId(github), words],
  );
}

export class TicketError extends Error {}

type Filing = { number: number; link: string };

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
      const issues = await changedIssues(mcp, github, since);
      const issue = issues.find((issue) => hasSignature(issue.body, key));
      return (
        issue && { number: issue.number, link: issueLink(github, issue.number) }
      );
    },
    async (mcp) => {
      const created = await mcp.call("issue_write", {
        method: "create",
        owner,
        repo,
        title,
        body: signed(body, key),
      });
      const { url } = createdSchema.parse(JSON.parse(created));
      return { number: Number(url.split("/").at(-1)), link: url };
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
