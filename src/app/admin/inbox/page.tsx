import type { Metadata } from "next";
import { Suspense } from "react";

import {
  review,
  runReminders,
  uploadDocuments,
} from "@/app/admin/inbox/actions";
import { InboxRefresh } from "@/components/inbox-refresh";
import { InboxTable } from "@/components/inbox-table";
import { InboxUpload } from "@/components/inbox-upload";
import { OutboxList } from "@/components/outbox-list";
import { PendingButton } from "@/components/pending-button";
import { Skeleton } from "@/components/ui/skeleton";
import { END_STATUSES, listInbox } from "@/lib/inbox";
import { listNotifications } from "@/lib/notify";

export const metadata: Metadata = {
  title: "Inbox",
};

async function Documents() {
  const items = await listInbox();
  return (
    <>
      <InboxTable items={items} review={review} />
      <InboxRefresh
        unfinished={items.some((item) => !END_STATUSES.includes(item.status))}
      />
    </>
  );
}

async function Outbox() {
  return <OutboxList notifications={await listNotifications()} />;
}

// The admin layout provides the <main> landmark and the side navigation.
export default function AdminInboxPage() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
          Inbox
        </h1>
        <p className="text-muted-foreground">
          Upload documents and WorkBot files each one as a request. Review the
          ones it isn&apos;t sure about before they&apos;re filed.
        </p>
      </div>
      <InboxUpload action={uploadDocuments} />
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">Documents</h2>
        <Suspense fallback={<Skeleton className="h-24 w-full" />}>
          <Documents />
        </Suspense>
      </section>
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Outbox</h2>
          <form action={runReminders}>
            <PendingButton
              type="submit"
              variant="outline"
              busyLabel="Running the reminders…"
            >
              Run the reminders now
            </PendingButton>
          </form>
        </div>
        <Suspense fallback={<Skeleton className="h-24 w-full" />}>
          <Outbox />
        </Suspense>
      </section>
    </>
  );
}
