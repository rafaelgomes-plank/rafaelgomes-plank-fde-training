import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { requestFiltersHref, type RequestFilters } from "@/lib/request-filters";

type RequestPaginationProps = {
  filters: RequestFilters;
  page: number;
  pageCount: number;
};

const linkClass = buttonVariants({ variant: "outline", size: "sm" });

export function RequestPagination({
  filters,
  page,
  pageCount,
}: RequestPaginationProps) {
  if (pageCount <= 1) return null;

  return (
    <nav
      aria-label="Request pages"
      className="flex items-center justify-between gap-4"
    >
      <div className="flex-1">
        {page > 1 && (
          <Link
            href={requestFiltersHref(filters, page - 1)}
            className={linkClass}
          >
            Newer
          </Link>
        )}
      </div>
      <span className="text-sm text-muted-foreground">
        Page {page} of {pageCount}
      </span>
      <div className="flex flex-1 justify-end">
        {page < pageCount && (
          <Link
            href={requestFiltersHref(filters, page + 1)}
            className={linkClass}
          >
            Older
          </Link>
        )}
      </div>
    </nav>
  );
}
