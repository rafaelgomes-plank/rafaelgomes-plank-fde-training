import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { Suspense } from "react";

import { RequestTable, RequestTableSkeleton } from "@/components/request-table";
import {
  RequestStatusCards,
  RequestStatusCardsSkeleton,
} from "@/components/request-status-cards";
import { buttonVariants } from "@/components/ui/button";
import { countRequestsByStatus, listRequests } from "@/lib/requests";

export const metadata: Metadata = {
  title: "Overview",
};

const LATEST_REQUESTS_LIMIT = 5;

// Counts and the list are read on every visit, so new requests show up.
async function StatusCounts() {
  return <RequestStatusCards counts={await countRequestsByStatus()} />;
}

async function LatestRequests() {
  return (
    <RequestTable
      requests={await listRequests({ limit: LATEST_REQUESTS_LIMIT })}
    />
  );
}

export default function AdminOverviewPage() {
  return (
    <>
      <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
        Overview
      </h1>
      <Suspense fallback={<RequestStatusCardsSkeleton />}>
        <StatusCounts />
      </Suspense>
      <section
        aria-labelledby="latest-requests"
        className="flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id="latest-requests" className="text-xl font-semibold">
            Latest requests
          </h2>
          <Link
            href="/requests"
            className={buttonVariants({ variant: "ghost", className: "gap-2" })}
          >
            All requests
            <ArrowRightIcon aria-hidden="true" data-icon="inline-end" />
          </Link>
        </div>
        <Suspense fallback={<RequestTableSkeleton />}>
          <LatestRequests />
        </Suspense>
      </section>
    </>
  );
}
