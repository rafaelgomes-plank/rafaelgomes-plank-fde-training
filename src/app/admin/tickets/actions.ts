"use server";

import { refresh } from "next/cache";

import {
  mapContacts,
  mapRequests,
  pullTickets,
  reconcileTickets,
} from "@/lib/tickets";

// TODO(auth): require a signed-in admin for both.

export async function syncNow(): Promise<void> {
  await pullTickets();
  await mapRequests();
  await mapContacts();
  refresh();
}

export async function reconcileNow(): Promise<void> {
  await reconcileTickets();
  refresh();
}
