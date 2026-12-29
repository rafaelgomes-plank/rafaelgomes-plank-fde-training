"use server";

import { refresh } from "next/cache";

import { syncTickets } from "@/lib/tickets";

export async function syncNow(): Promise<void> {
  // TODO(auth): require a signed-in admin.
  await syncTickets();
  refresh();
}
