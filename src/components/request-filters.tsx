import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  requestFiltersHref,
  type RequestFilters as Filters,
} from "@/lib/request-filters";
import {
  REQUEST_STATUS_LABELS,
  REQUEST_TEAM_LABELS,
} from "@/lib/request-labels";
import { RequestStatus, RequestTeam } from "@/lib/request-schema";
import { cn } from "@/lib/utils";

type FilterOption<Value> = { value: Value | undefined; label: string };

function withAll<Value extends string>(
  labels: Record<Value, string>,
): FilterOption<Value>[] {
  return [
    { value: undefined, label: "All" },
    ...(Object.entries(labels) as [Value, string][]).map(([value, label]) => ({
      value,
      label,
    })),
  ];
}

const rows = [
  { key: "team", label: "Team", options: withAll(REQUEST_TEAM_LABELS) },
  { key: "status", label: "Status", options: withAll(REQUEST_STATUS_LABELS) },
] as const satisfies {
  key: keyof Filters;
  label: string;
  options: FilterOption<RequestTeam | RequestStatus>[];
}[];

const rowLabelClass = "w-14 shrink-0 text-sm text-muted-foreground";

type RequestFiltersProps = {
  filters: Filters;
};

// Links, not a form: every filtered list has its own address and works
// without JavaScript. Each link keeps the other row's selection.
export function RequestFilters({ filters }: RequestFiltersProps) {
  return (
    <nav aria-label="Filter requests" className="flex flex-col gap-2">
      {rows.map(({ key, label, options }) => (
        <div key={key} className="flex flex-wrap items-center gap-2">
          <span id={`request-filter-${key}`} className={rowLabelClass}>
            {label}
          </span>
          <ul
            aria-labelledby={`request-filter-${key}`}
            className="flex flex-wrap gap-1"
          >
            {options.map(({ value, label: optionLabel }) => {
              const current = filters[key] === value;
              return (
                <li key={optionLabel}>
                  <Link
                    href={requestFiltersHref({ ...filters, [key]: value })}
                    scroll={false}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "sm" }),
                      "text-muted-foreground",
                      current && "bg-muted font-semibold text-foreground",
                    )}
                  >
                    {optionLabel}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function RequestFiltersSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      {rows.map(({ key, label, options }) => (
        <div key={key} className="flex flex-wrap items-center gap-2">
          <span className={rowLabelClass}>{label}</span>
          <div className="flex flex-wrap gap-1">
            {options.map(({ label: optionLabel }) => (
              <Skeleton key={optionLabel} className="h-7 w-16" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// For when requests exist but none match; the table's own empty state covers
// when there are no requests at all.
export function NoMatchingRequests() {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>No requests match these filters.</EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        <Link
          href={requestFiltersHref({})}
          scroll={false}
          className={buttonVariants({ variant: "outline" })}
        >
          Clear filters
        </Link>
      </EmptyContent>
    </Empty>
  );
}
