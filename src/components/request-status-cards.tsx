import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { REQUEST_STATUS_LABELS } from "@/lib/request-labels";
import { RequestStatus } from "@/lib/request-schema";

const statuses = Object.values(RequestStatus);

function RequestStatusCardsShell({
  renderCount,
}: {
  renderCount: (status: RequestStatus) => React.ReactNode;
}) {
  return (
    <ul className="grid gap-4 sm:grid-cols-3">
      {statuses.map((status) => (
        <li key={status}>
          <Card>
            <CardHeader>
              <CardTitle className="text-muted-foreground">
                {REQUEST_STATUS_LABELS[status]}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-semibold tabular-nums">
              {renderCount(status)}
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

type RequestStatusCardsProps = {
  counts: Record<RequestStatus, number>;
};

export function RequestStatusCards({ counts }: RequestStatusCardsProps) {
  return <RequestStatusCardsShell renderCount={(status) => counts[status]} />;
}

export function RequestStatusCardsSkeleton() {
  return (
    <RequestStatusCardsShell
      renderCount={() => <Skeleton className="h-9 w-12" />}
    />
  );
}
