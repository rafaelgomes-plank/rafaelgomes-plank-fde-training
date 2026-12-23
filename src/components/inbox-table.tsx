import Link from "next/link";

import { InboxStatusBadge } from "@/components/inbox-status-badge";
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
import { fieldLabel, formatValue, KIND_LABELS } from "@/lib/document-format";
import { formatRequestDate } from "@/lib/format-date";
import type { InboxItem } from "@/lib/inbox";
import {
  REQUEST_STORE_FULL_MESSAGE,
  RequestStoreFullError,
} from "@/lib/request-errors";

const STORE_FULL = new RequestStoreFullError().message;

const cellClass = "px-4 py-3";

type ReviewAction = (id: string, decision: string) => Promise<void>;

// The raw error stays in the database; the page shows a sentence.
function failureSentence(error: string | null): string {
  if (error === STORE_FULL) return REQUEST_STORE_FULL_MESSAGE;
  return DOCUMENT_READ_FAILED;
}

const linkClass = "underline-offset-4 hover:underline focus-visible:underline";

// A filed document links to its request.
function DocumentName({ item }: { item: InboxItem }) {
  if (item.status !== "stored" || !item.requestId) return item.name;
  return (
    <Link href={`/requests/${item.requestId}`} className={linkClass}>
      {item.name}
    </Link>
  );
}

function Status({ item, review }: { item: InboxItem; review: ReviewAction }) {
  const problem =
    item.status === "failed" ? failureSentence(item.error) : undefined;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <InboxStatusBadge status={item.status} problem={problem} />
      {item.status === "awaiting_review" ? (
        <ReviewButtons id={item.id} review={review} />
      ) : null}
    </div>
  );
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
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id}>
              <TableCell
                className={`${cellClass} font-medium whitespace-normal wrap-anywhere`}
              >
                <DocumentName item={item} />
              </TableCell>
              <TableCell className={cellClass}>
                {item.kind ? KIND_LABELS[item.kind] : null}
              </TableCell>
              <TableCell className={cellClass}>
                <Status item={item} review={review} />
              </TableCell>
              <TableCell
                className={`${cellClass} whitespace-normal wrap-anywhere`}
              >
                {(item.review ?? []).map((field) => (
                  <div key={field}>
                    {`${fieldLabel(field)}: ${formatValue(item.record?.[field])}`}
                  </div>
                ))}
              </TableCell>
              <TableCell className={cellClass}>
                <time dateTime={item.receivedAt}>
                  {formatRequestDate(item.receivedAt)}
                </time>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
