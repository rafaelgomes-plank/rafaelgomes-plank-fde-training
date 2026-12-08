import { Badge } from "@/components/ui/badge";
import {
  REQUEST_PRIORITY_LABELS,
  REQUEST_STATUS_LABELS,
} from "@/lib/request-labels";
import { RequestPriority, RequestStatus } from "@/lib/request-schema";

type BadgeProps = React.ComponentProps<typeof Badge>;

const priorityBadgeProps = {
  [RequestPriority.Low]: { variant: "outline" },
  [RequestPriority.Normal]: { variant: "secondary" },
  [RequestPriority.High]: { variant: "destructive" },
} as const satisfies Record<RequestPriority, BadgeProps>;

const statusBadgeProps = {
  [RequestStatus.Open]: { variant: "default" },
  [RequestStatus.InProgress]: {
    className: "bg-info/10 text-info dark:bg-info/20",
  },
  [RequestStatus.Done]: {
    className: "bg-success/10 text-success dark:bg-success/20",
  },
} as const satisfies Record<RequestStatus, BadgeProps>;

export function RequestPriorityBadge({
  priority,
}: {
  priority: RequestPriority;
}) {
  return (
    <Badge {...priorityBadgeProps[priority]}>
      {REQUEST_PRIORITY_LABELS[priority]}
    </Badge>
  );
}

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  return (
    <Badge {...statusBadgeProps[status]}>{REQUEST_STATUS_LABELS[status]}</Badge>
  );
}
