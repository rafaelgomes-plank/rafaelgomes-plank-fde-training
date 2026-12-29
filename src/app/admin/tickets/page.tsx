import type { Metadata } from "next";
import { Suspense } from "react";

import { reconcileNow, syncNow } from "@/app/admin/tickets/actions";
import { Notice } from "@/components/notice";
import { RuleChanges, TicketsTable } from "@/components/tickets-table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type CacheStats, cacheStats } from "@/lib/cache";
import { githubConfig } from "@/lib/github";
import {
  lastPull,
  listContacts,
  type ListedContact,
  listTickets,
  type TicketStats,
  ticketStats,
} from "@/lib/tickets";

export const metadata: Metadata = {
  title: "Tickets",
};

const seconds = (lag: number | null) =>
  lag === null ? null : `${Math.round(lag)} s`;

function pageReads({ reads, hits, age }: CacheStats) {
  if (reads === 0) return null;
  const rate = `${reads} reads, ${Math.round((100 * hits) / reads)}% fresh hits`;
  return age === null ? rate : `${rate}, ${Math.round(age / 60)} min old`;
}

function Cards({ stats, cache }: { stats: TicketStats; cache: CacheStats }) {
  const cards = {
    "Tickets in the copy": stats.size || null,
    "Median lag by webhook": seconds(stats.webhookLag),
    "Median lag by pull": seconds(stats.pullLag),
    "Fixed by reconciliation": stats.reconciled
      ? `${stats.missed} missed, ${stats.gone} gone`
      : null,
    "Web pages from the cache": pageReads(cache),
  };
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Object.entries(cards).map(([title, value]) => (
        <li key={title}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="text-muted-foreground">{title}</CardTitle>
            </CardHeader>
            <CardContent className="text-xl font-semibold tabular-nums">
              {value ?? "No data yet"}
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function Contacts({ contacts }: { contacts: ListedContact[] }) {
  if (contacts.length === 0) {
    return <p className="text-muted-foreground">No contacts yet.</p>;
  }
  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {["Name", "Company", "Email", "Phone", "Source", "Rules"].map(
              (heading) => (
                <TableHead key={heading} className="px-4">
                  {heading}
                </TableHead>
              ),
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {contacts.map(
            ({ id, name, company, email, phone, source, changes }) => (
              <TableRow key={id}>
                <TableCell className="px-4 py-3 font-medium">{name}</TableCell>
                <TableCell className="px-4 py-3">{company}</TableCell>
                <TableCell className="px-4 py-3">{email}</TableCell>
                <TableCell className="px-4 py-3">{phone}</TableCell>
                <TableCell className="px-4 py-3">{source}</TableCell>
                <TableCell className="px-4 py-3">
                  <RuleChanges changes={changes} />
                </TableCell>
              </TableRow>
            ),
          )}
        </TableBody>
      </Table>
    </div>
  );
}

async function Tickets() {
  // Before the configuration, so the build doesn't fix its value.
  const [tickets, contacts, stats, cache, pulledAt] = await Promise.all([
    listTickets(),
    listContacts(),
    ticketStats(),
    cacheStats(),
    lastPull(),
  ]);
  return (
    <>
      {!githubConfig() && (
        <Notice>
          No ticketing system is connected, so no issues are pulled.
        </Notice>
      )}
      <Cards stats={stats} cache={cache} />
      <TicketsTable
        tickets={tickets}
        pulledAt={pulledAt}
        sync={syncNow}
        reconcile={reconcileNow}
      />
      <h2 className="text-xl font-semibold tracking-tight">Contacts</h2>
      <Contacts contacts={contacts} />
    </>
  );
}

export default function AdminTicketsPage() {
  return (
    <>
      <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
        Tickets
      </h1>
      <p className="text-center text-muted-foreground md:text-left">
        How far behind each path left the copy, what the reconciliation fixed,
        and how old the web pages were, over the last 24 hours.
      </p>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Tickets />
      </Suspense>
    </>
  );
}
