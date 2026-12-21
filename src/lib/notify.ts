import "server-only";

import { z } from "zod";

import { query } from "@/lib/db";
import { storable } from "@/lib/reports";

// The outbox: what a mail or chat integration would send. Nothing sends it yet.

const COLUMNS = `id, recipient, message, link,
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"`;

export const notificationSchema = z.object({
  id: z.uuid(),
  recipient: z.string(),
  message: z.string(),
  link: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export type Notification = z.infer<typeof notificationSchema>;

export async function notify(
  recipient: string,
  message: string,
  link: string | null,
): Promise<Notification> {
  const [row] = await query(
    `INSERT INTO notifications (recipient, message, link)
     VALUES ($1, $2, $3)
     RETURNING ${COLUMNS}`,
    [storable(recipient), storable(message), link],
  );
  return notificationSchema.parse(row);
}

// Newest first.
export async function listNotifications(): Promise<Notification[]> {
  const rows = await query(
    `SELECT ${COLUMNS} FROM notifications ORDER BY created_at DESC, seq DESC`,
    [],
  );
  return rows.map((row) => notificationSchema.parse(row));
}
