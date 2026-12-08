import {
  RequestPriorityBadge,
  RequestStatusBadge,
} from "@/components/request-badges";
import { RequestStatusButtons } from "@/components/request-status-buttons";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { REQUEST_TEAM_LABELS } from "@/lib/request-labels";
import type { WorkRequest } from "@/lib/request-schema";

const titleClass = "text-3xl font-semibold tracking-tight";

// Rendered on the server, so pinned to UTC and labelled as such rather than
// showing the server's own time zone.
const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function formatRequestDate(iso: string): string {
  return `${dateFormat.format(new Date(iso))} UTC`;
}

function RequestDetailShell({
  title,
  badges,
  actions,
  details,
  dates,
}: {
  title: React.ReactNode;
  badges: React.ReactNode;
  actions: React.ReactNode;
  details: React.ReactNode;
  dates: { createdAt: React.ReactNode; updatedAt: React.ReactNode };
}) {
  return (
    <>
      <div className="flex flex-col gap-4">
        {title}
        <div className="flex flex-wrap items-center gap-2">{badges}</div>
      </div>
      {actions}
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>{details}</CardContent>
      </Card>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <dt className="text-muted-foreground">Created</dt>
          <dd>{dates.createdAt}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-muted-foreground">Last updated</dt>
          <dd>{dates.updatedAt}</dd>
        </div>
      </dl>
    </>
  );
}

export function RequestDetail({ request }: { request: WorkRequest }) {
  return (
    <RequestDetailShell
      title={<h1 className={`${titleClass} break-words`}>{request.title}</h1>}
      badges={
        <>
          <Badge variant="outline">{REQUEST_TEAM_LABELS[request.team]}</Badge>
          <RequestPriorityBadge priority={request.priority} />
          <RequestStatusBadge status={request.status} />
        </>
      }
      actions={<RequestStatusButtons request={request} />}
      details={
        <p className="leading-7 break-words whitespace-pre-wrap">
          {request.details}
        </p>
      }
      dates={{
        createdAt: (
          <time dateTime={request.createdAt}>
            {formatRequestDate(request.createdAt)}
          </time>
        ),
        updatedAt: (
          <time dateTime={request.updatedAt}>
            {formatRequestDate(request.updatedAt)}
          </time>
        ),
      }}
    />
  );
}

export function RequestDetailSkeleton() {
  return (
    <RequestDetailShell
      title={<Skeleton className="h-9 w-2/3" />}
      badges={Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-5 w-16 rounded-4xl" />
      ))}
      actions={
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 2 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-36 rounded-lg" />
          ))}
        </div>
      }
      details={
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-4/5" />
        </div>
      }
      dates={{
        createdAt: <Skeleton className="h-5 w-40" />,
        updatedAt: <Skeleton className="h-5 w-40" />,
      }}
    />
  );
}
