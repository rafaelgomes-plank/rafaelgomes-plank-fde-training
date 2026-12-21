import Link from "next/link";

import { formatRequestDate } from "@/lib/format-date";
import type { Notification } from "@/lib/notify";

// Newest first.
export function OutboxList({
  notifications,
}: {
  notifications: Notification[];
}) {
  if (notifications.length === 0) {
    return <p className="text-muted-foreground">No notifications yet.</p>;
  }

  return (
    <ul className="flex flex-col divide-y rounded-lg border bg-card">
      {notifications.map((notification) => (
        <li key={notification.id} className="flex flex-col gap-1 px-4 py-3">
          <p className="wrap-anywhere">
            {notification.link ? (
              <Link
                href={notification.link}
                className="underline-offset-4 hover:underline focus-visible:underline"
              >
                {notification.message}
              </Link>
            ) : (
              notification.message
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            To {notification.recipient} ·{" "}
            <time dateTime={notification.createdAt}>
              {formatRequestDate(notification.createdAt)}
            </time>
          </p>
        </li>
      ))}
    </ul>
  );
}
