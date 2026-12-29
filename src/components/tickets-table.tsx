"use client";

import { useActionState } from "react";

import { PendingButton } from "@/components/pending-button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatRequestDate } from "@/lib/format-date";
import type { ListedTicket } from "@/lib/tickets";

type TicketsTableProps = {
  tickets: ListedTicket[];
  pulledAt: string | undefined;
  sync: () => Promise<void>;
};

export function TicketsTable({ tickets, pulledAt, sync }: TicketsTableProps) {
  const [problem, submit] = useActionState(
    () =>
      sync().then(
        () => "",
        () => "The tickets couldn't be pulled. Try again in a moment.",
      ),
    "",
  );

  return (
    <>
      <form action={submit} className="flex flex-wrap items-center gap-4">
        <PendingButton type="submit" variant="outline" busyLabel="Syncing…">
          Sync now
        </PendingButton>
        <p className="text-sm text-muted-foreground">
          {pulledAt
            ? `Last pulled ${formatRequestDate(pulledAt)}`
            : "Not pulled yet"}
        </p>
        <p aria-live="polite" className="text-sm text-destructive empty:hidden">
          {problem}
        </p>
      </form>
      {tickets.length === 0 ? (
        <p className="text-muted-foreground">No tickets yet.</p>
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4">Ticket</TableHead>
                <TableHead className="px-4">State</TableHead>
                <TableHead className="px-4">Assignee</TableHead>
                <TableHead className="px-4">Labels</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tickets.map((ticket) => (
                <TableRow key={ticket.id}>
                  <TableCell className="px-4 py-3 font-medium whitespace-normal wrap-anywhere">
                    <a
                      href={ticket.link}
                      className="underline-offset-4 hover:underline focus-visible:underline"
                    >
                      {ticket.title}
                    </a>
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <Badge
                      variant={
                        ticket.state === "open" ? "default" : "secondary"
                      }
                    >
                      {ticket.state}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-4 py-3">{ticket.assignee}</TableCell>
                  <TableCell className="px-4 py-3">
                    {ticket.labels.join(", ")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
