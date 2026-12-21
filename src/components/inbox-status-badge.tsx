"use client";

import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { InboxStatus } from "@/lib/inbox";

type BadgeProps = React.ComponentProps<typeof Badge>;

const STATUS_LABELS = {
  received: "Received",
  extracted: "Read",
  awaiting_review: "Waiting for review",
  stored: "Filed",
  rejected: "Rejected",
  expired: "Expired",
  failed: "Failed",
} as const satisfies Record<InboxStatus, string>;

const statusBadgeProps = {
  received: { variant: "outline" },
  extracted: { variant: "secondary" },
  awaiting_review: {
    className: "bg-warning/10 text-warning dark:bg-warning/20",
  },
  stored: { className: "bg-success/10 text-success dark:bg-success/20" },
  rejected: { variant: "secondary" },
  expired: { variant: "secondary" },
  failed: { variant: "destructive" },
} as const satisfies Record<InboxStatus, BadgeProps>;

// A failed chip says why on hover or focus, and to screen readers as it is read.
export function InboxStatusBadge({
  status,
  problem,
}: {
  status: InboxStatus;
  problem?: string;
}) {
  const badge = (
    <Badge {...statusBadgeProps[status]}>
      {STATUS_LABELS[status]}
      {problem ? <span className="sr-only">: {problem}</span> : null}
    </Badge>
  );
  if (!problem) return badge;
  return (
    <Tooltip>
      <TooltipTrigger className="cursor-help rounded-4xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {badge}
      </TooltipTrigger>
      <TooltipContent>{problem}</TooltipContent>
    </Tooltip>
  );
}
