import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Suspense } from "react";

import {
  NoMatchingRequests,
  RequestFilters,
  RequestFiltersSkeleton,
} from "@/components/request-filters";
import { RequestPagination } from "@/components/request-pagination";
import { RequestTable, RequestTableSkeleton } from "@/components/request-table";
import { buttonVariants } from "@/components/ui/button";
import {
  parseRequestFilters,
  parseRequestPage,
  type RequestFilters as Filters,
} from "@/lib/request-filters";
import { listRequestsWithTotal } from "@/lib/requests";

export const metadata: Metadata = {
  title: "Requests",
};

type FiltersPromise = { filters: Promise<Filters> };

async function FilterLinks({ filters }: FiltersPromise) {
  return <RequestFilters filters={await filters} />;
}

async function RequestList({
  filters: filtersPromise,
  page: pagePromise,
}: FiltersPromise & { page: Promise<number> }) {
  const filters = await filtersPromise;
  const { requests, total, page, pageCount } = await listRequestsWithTotal(
    filters,
    await pagePromise,
  );
  // With no requests at all, the table's own empty state shows instead.
  if (requests.length === 0 && total > 0) {
    return <NoMatchingRequests />;
  }
  return (
    <>
      <RequestTable requests={requests} />
      <RequestPagination filters={filters} page={page} pageCount={pageCount} />
    </>
  );
}

export default function RequestsPage({ searchParams }: PageProps<"/requests">) {
  // Not awaited, so the heading stays in the prerendered shell.
  const filters = searchParams.then(parseRequestFilters);
  const page = searchParams.then(parseRequestPage);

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
      <div className="flex flex-col gap-6">
        <Suspense fallback={<RequestFiltersSkeleton />}>
          <FilterLinks filters={filters} />
        </Suspense>
        <Suspense fallback={<RequestTableSkeleton />}>
          <RequestList filters={filters} page={page} />
        </Suspense>
      </div>
    </main>
  );
}
