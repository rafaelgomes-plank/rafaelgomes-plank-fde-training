import { changeRequestStatus } from "@/app/requests/[id]/actions";
import { Button } from "@/components/ui/button";
import {
  REQUEST_STATUS_LABELS,
  RequestStatus,
  type WorkRequest,
} from "@/lib/request-model";

type RequestStatusButtonsProps = {
  request: Pick<WorkRequest, "id" | "status">;
};

// One form per button, so each works without JavaScript.
export function RequestStatusButtons({ request }: RequestStatusButtonsProps) {
  const statuses = Object.values(RequestStatus).filter(
    (status) => status !== request.status,
  );

  return (
    <div className="flex flex-wrap gap-2">
      {statuses.map((status) => (
        <form key={status} action={changeRequestStatus}>
          <input type="hidden" name="id" value={request.id} />
          <input type="hidden" name="status" value={status} />
          <Button type="submit" variant="outline" size="lg">
            Mark as {REQUEST_STATUS_LABELS[status]}
          </Button>
        </form>
      ))}
    </div>
  );
}
