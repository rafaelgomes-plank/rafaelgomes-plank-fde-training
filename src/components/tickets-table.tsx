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
import type { Change } from "@/lib/rules";
import type { ListedTicket } from "@/lib/tickets";

type TicketsTableProps = {
  tickets: ListedTicket[];
  pulledAt: string | undefined;
  sync: () => Promise<void>;
  reconcile: () => Promise<void>;
};

// What each rule changed.
export function RuleChanges({ changes }: { changes: Change[] }) {
  return (
    <ul className="text-xs text-muted-foreground">
      {changes.map(({ rule, from, to }) => (
        <li key={rule}>{`${rule}: ${from ?? "empty"} → ${to}`}</li>
      ))}
    </ul>
  );
}

type ReadFormProps = {
  label: string;
  busyLabel: string;
  read: () => Promise<void>;
};

function ReadForm({ label, busyLabel, read }: ReadFormProps) {
  const [problem, submit] = useActionState(
    () =>
      read().then(
        () => "",
        () => "The tickets couldn't be read. Try again in a moment.",
      ),
    "",
  );

  return (
    <form action={submit} className="flex flex-wrap items-center gap-4">
      <PendingButton type="submit" variant="outline" busyLabel={busyLabel}>
        {label}
      </PendingButton>
      <p aria-live="polite" className="text-sm text-destructive empty:hidden">
        {problem}
      </p>
    </form>
  );
}

export function TicketsTable({
  tickets,
  pulledAt,
  sync,
  reconcile,
}: TicketsTableProps) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <ReadForm label="Sync now" busyLabel="Syncing…" read={sync} />
        <ReadForm
          label="Reconcile now"
          busyLabel="Reconciling…"
          read={reconcile}
        />
        <p className="text-sm text-muted-foreground">
          {pulledAt
            ? `Last pulled ${formatRequestDate(pulledAt)}`
            : "Not pulled yet"}
        </p>
      </div>
      {tickets.length === 0 ? (
        <p className="text-muted-foreground">No tickets yet.</p>
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4">Ticket</TableHead>
                <TableHead className="px-4">State</TableHead>
                <TableHead className="px-4">Team</TableHead>
                <TableHead className="px-4">Assignee</TableHead>
                <TableHead className="px-4">Labels</TableHead>
                <TableHead className="px-4">Rules</TableHead>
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
                  <TableCell className="px-4 py-3">{ticket.team}</TableCell>
                  <TableCell className="px-4 py-3">{ticket.assignee}</TableCell>
                  <TableCell className="px-4 py-3">
                    {ticket.labels.join(", ")}
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <RuleChanges changes={ticket.changes} />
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
