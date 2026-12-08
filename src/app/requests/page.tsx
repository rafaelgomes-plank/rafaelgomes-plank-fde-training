import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { PlusIcon } from "lucide-react";
import { Suspense } from "react";

import { RequestTable, RequestTableSkeleton } from "@/components/request-table";
import { buttonVariants } from "@/components/ui/button";
import { listRequests } from "@/lib/requests";

export const metadata: Metadata = {
  title: "Requests",
};

async function RequestList() {
  // Read on every visit so a request shows up right after it's submitted.
  await connection();
  return <RequestTable requests={listRequests()} />;
}

export default function RequestsPage() {
  return (
    <main className="mx-auto flex w-full max-w-264 flex-1 flex-col gap-9 px-6 pt-12 pb-14 sm:px-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Requests</h1>
          <p className="text-muted-foreground">
            See every request and where it stands.
          </p>
        </div>
        <Link
          href="/requests/new"
          className={buttonVariants({
            className: "h-11 gap-2 rounded-md px-4 font-semibold",
          })}
        >
          <PlusIcon aria-hidden="true" data-icon="inline-start" />
          New request
        </Link>
      </div>
      <Suspense fallback={<RequestTableSkeleton />}>
        <RequestList />
      </Suspense>
    </main>
  );
}
