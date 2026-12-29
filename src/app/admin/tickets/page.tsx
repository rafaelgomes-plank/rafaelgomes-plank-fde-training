import type { Metadata } from "next";
import { Suspense } from "react";

import { syncNow } from "@/app/admin/tickets/actions";
import { Notice } from "@/components/notice";
import { TicketsTable } from "@/components/tickets-table";
import { Skeleton } from "@/components/ui/skeleton";
import { githubConfig } from "@/lib/github";
import { lastPull, listTickets } from "@/lib/tickets";

export const metadata: Metadata = {
  title: "Tickets",
};

async function Tickets() {
  // Before the configuration, so the build doesn't fix its value.
  const [tickets, pulledAt] = await Promise.all([listTickets(), lastPull()]);
  if (!githubConfig()) {
    return <Notice>No ticketing system is connected.</Notice>;
  }
  return <TicketsTable tickets={tickets} pulledAt={pulledAt} sync={syncNow} />;
}

export default function AdminTicketsPage() {
  return (
    <>
      <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
        Tickets
      </h1>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Tickets />
      </Suspense>
    </>
  );
}
