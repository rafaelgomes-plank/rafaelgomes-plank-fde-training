import "server-only";

import { z } from "zod";

import { query } from "@/lib/db";
import { connectGithub, githubConfig } from "@/lib/github";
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

// Oldest change first, so an issue that changes during the pull comes again at the end.
async function changedIssues(
  mcp: Mcp,
  repository: { owner: string; repo: string },
  since: string | undefined,
): Promise<Issue[]> {
  const issues = new Map<number, Issue>();
  let after: string | null | undefined;
  do {
    const page = await mcp.call("list_issues", {
      ...repository,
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
  const { token, owner, repo } = config;
  const [{ since }] = await query<{ since: string | null }>(
    `SELECT to_char(max(updated_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS since
     FROM tickets WHERE starts_with(id, $1)`,
    [`${owner}/${repo}#`],
  );
  const issues = await withMcp(
    () => connectGithub(token),
    (mcp) => changedIssues(mcp, { owner, repo }, since ?? undefined),
  );
  const rows = issues.map(({ assignees, ...issue }) => ({
    ...issue,
    id: `${owner}/${repo}#${issue.number}`,
    source: SOURCE,
    assignee: assignees[0],
    link: `https://github.com/${owner}/${repo}/issues/${issue.number}`,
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
