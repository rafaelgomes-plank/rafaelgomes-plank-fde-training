import type { Metadata } from "next";
import { Suspense } from "react";

import { TraceSummary } from "@/components/trace-summary";
import { Skeleton } from "@/components/ui/skeleton";
import { traceSummary } from "@/lib/tracing";

export const metadata: Metadata = {
  title: "Traces",
};

const HOURS = 24;

// Read on every visit, so new calls show up.
async function Summary() {
  return <TraceSummary summary={await traceSummary(HOURS)} />;
}

export default function AdminTracesPage() {
  return (
    <>
      <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
        Traces
      </h1>
      <p className="text-center text-muted-foreground md:text-left">
        Every model call in the last 24 hours: what it cost, how long it took,
        and who it was charged to.
      </p>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Summary />
      </Suspense>
    </>
  );
}
