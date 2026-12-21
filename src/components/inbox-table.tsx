import Link from "next/link";

import { ReviewButtons } from "@/components/review-buttons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DOCUMENT_READ_FAILED } from "@/lib/document-limits";
import { fieldLabel, KIND_LABELS } from "@/lib/document-format";
import { formatRequestDate } from "@/lib/format-date";
import type { InboxItem, InboxStatus } from "@/lib/inbox";
import {
  REQUEST_STORE_FULL_MESSAGE,
  RequestStoreFullError,
} from "@/lib/request-errors";

const STATUS_LABELS = {
  received: "Received",
  extracted: "Read",
  awaiting_review: "Waiting for review",
  stored: "Filed",
  rejected: "Rejected",
  expired: "Expired",
  failed: "Failed",
} as const satisfies Record<InboxStatus, string>;

const STORE_FULL = new RequestStoreFullError().message;

const cellClass = "px-4 py-3";

type ReviewAction = (id: string, decision: string) => Promise<void>;

// The raw error stays in the database; the page shows a sentence.
function failureSentence(error: string | null): string {
  if (error === STORE_FULL) return REQUEST_STORE_FULL_MESSAGE;
  return DOCUMENT_READ_FAILED;
}

function Outcome({ item, review }: { item: InboxItem; review: ReviewAction }) {
  if (item.status === "awaiting_review") {
    return <ReviewButtons id={item.id} review={review} />;
  }
  if (item.status === "stored" && item.requestId) {
    return (
      <Link
        href={`/requests/${item.requestId}`}
        className="underline-offset-4 hover:underline focus-visible:underline"
      >
        Open the request
      </Link>
    );
  }
  if (item.status === "failed") {
    return (
      <span className="text-muted-foreground">
        {failureSentence(item.error)}
      </span>
    );
  }
  return null;
}

export function InboxTable({
  items,
  review,
}: {
  items: InboxItem[];
  review: ReviewAction;
}) {
  if (items.length === 0) {
    return <p className="text-muted-foreground">No documents yet.</p>;
  }

  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4">Document</TableHead>
            <TableHead className="px-4">Kind</TableHead>
            <TableHead className="px-4">Status</TableHead>
            <TableHead className="px-4">Fields to check</TableHead>
            <TableHead className="px-4">Received</TableHead>
            <TableHead className="px-4">
              <span className="sr-only">Outcome</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id}>
              <TableCell
                className={`${cellClass} font-medium whitespace-normal wrap-anywhere`}
              >
                {item.name}
              </TableCell>
              <TableCell className={cellClass}>
                {item.kind ? KIND_LABELS[item.kind] : null}
              </TableCell>
              <TableCell className={cellClass}>
                {STATUS_LABELS[item.status]}
              </TableCell>
              <TableCell className={`${cellClass} whitespace-normal`}>
                {(item.review ?? []).map(fieldLabel).join(", ")}
              </TableCell>
              <TableCell className={cellClass}>
                <time dateTime={item.receivedAt}>
                  {formatRequestDate(item.receivedAt)}
                </time>
              </TableCell>
              <TableCell className={`${cellClass} whitespace-normal`}>
                <Outcome item={item} review={review} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
