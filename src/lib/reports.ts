import "server-only";

import { io } from "next/cache";
import { z } from "zod";

import { query } from "@/lib/db";
import type { Finding } from "@/lib/investigate";

const reportSchema = z.object({
  id: z.uuid(),
  report: z.string(),
  findings: z.array(
    z.object({
      text: z.string(),
      source: z.object({
        number: z.number().int(),
        title: z.string(),
        location: z.string(),
        web: z.boolean(),
      }),
    }),
  ),
  // In dollars.
  dollars: z.number(),
  createdAt: z.iso.datetime(),
});

export type Report = z.infer<typeof reportSchema>;

const COLUMNS = `id, report, findings, dollars,
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"`;

// Postgres refuses NUL characters and broken surrogate pairs, which a web page can put in a finding.
export function storable(text: string): string {
  return text.replaceAll("\0", "").toWellFormed();
}

export async function saveReport(
  requestId: string,
  {
    report,
    findings,
    dollars,
  }: { report: string; findings: Finding[]; dollars: number },
): Promise<void> {
  const stored = JSON.stringify(findings, (_, value) =>
    typeof value === "string" ? storable(value) : value,
  );
  // Through text, since the two drivers encode a jsonb parameter differently.
  await query(
    `INSERT INTO reports (request_id, report, findings, dollars)
     VALUES ($1::uuid, $2, $3::text::jsonb, $4)`,
    [requestId, storable(report), stored, dollars],
  );
}

export async function latestReport(
  requestId: string,
): Promise<Report | undefined> {
  await io();
  // Postgres rejects a non-uuid id instead of matching nothing.
  if (!z.uuid().safeParse(requestId).success) return undefined;
  const [row] = await query(
    `SELECT ${COLUMNS} FROM reports
     WHERE request_id = $1::uuid
     ORDER BY created_at DESC, seq DESC
     LIMIT 1`,
    [requestId],
  );
  if (!row) return undefined;

  // A bad report is left out, so it can't take the whole request page down.
  const parsed = reportSchema.safeParse(row);
  if (parsed.success) return parsed.data;
  console.error(
    `Report of request ${requestId} can't be read: ${z.prettifyError(parsed.error)}`,
  );
  return undefined;
}

// Returns the run's id, or undefined while another run holds the request.
// A run that died frees it after 5 minutes, the longest the page lets one take.
export async function claimInvestigation(
  requestId: string,
): Promise<string | undefined> {
  const run = crypto.randomUUID();
  const [claimed] = await query(
    `INSERT INTO investigations AS held (request_id, run, started_at)
     VALUES ($1::uuid, $2::uuid, now())
     ON CONFLICT (request_id) DO UPDATE
       SET run = excluded.run, started_at = excluded.started_at
       WHERE held.started_at <= now() - interval '5 minutes'
     RETURNING run`,
    [requestId, run],
  );
  return claimed && run;
}

// Frees only the run's own claim, since a newer run may have taken over.
export async function releaseInvestigation(
  requestId: string,
  run: string,
): Promise<void> {
  await query(
    "DELETE FROM investigations WHERE request_id = $1::uuid AND run = $2::uuid",
    [requestId, run],
  );
}
