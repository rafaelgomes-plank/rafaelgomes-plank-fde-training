import Link from "next/link";

import {
  RequestPriorityBadge,
  RequestStatusBadge,
} from "@/components/request-badges";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { REQUEST_TEAM_LABELS } from "@/lib/request-labels";
import type { WorkRequest } from "@/lib/request-schema";

const cellClass = "px-4 py-3";

function RequestTableShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4">Request</TableHead>
            <TableHead className="px-4">Team</TableHead>
            <TableHead className="px-4">Priority</TableHead>
            <TableHead className="px-4">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </div>
  );
}

export function RequestTable({ requests }: { requests: WorkRequest[] }) {
  if (requests.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No requests yet</EmptyTitle>
          <EmptyDescription>
            Requests you create will show up here.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <RequestTableShell>
      {requests.map((request) => (
        <TableRow key={request.id}>
          <TableCell className={`${cellClass} font-medium whitespace-normal`}>
            <Link
              href={`/requests/${request.id}`}
              className="underline-offset-4 hover:underline focus-visible:underline"
            >
              {request.title}
            </Link>
          </TableCell>
          <TableCell className={cellClass}>
            {REQUEST_TEAM_LABELS[request.team]}
          </TableCell>
          <TableCell className={cellClass}>
            <RequestPriorityBadge priority={request.priority} />
          </TableCell>
          <TableCell className={cellClass}>
            <RequestStatusBadge status={request.status} />
          </TableCell>
        </TableRow>
      ))}
    </RequestTableShell>
  );
}

export function RequestTableSkeleton() {
  return (
    <RequestTableShell>
      {Array.from({ length: 3 }, (_, row) => (
        <TableRow key={row}>
          {Array.from({ length: 4 }, (_, cell) => (
            <TableCell key={cell} className={cellClass}>
              <Skeleton className="h-5 w-24" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </RequestTableShell>
  );
}
