import type { Metadata } from "next";
import { Suspense } from "react";

import { EvalScoreboard } from "@/components/eval-scoreboard";
import { Skeleton } from "@/components/ui/skeleton";
import { readFleets, readFrameworks, readScoreboard } from "@/lib/scoreboard";
import { fallbacks } from "@/lib/tracing";

export const metadata: Metadata = {
  title: "Evals",
};

const HOURS = 24;

async function Scoreboard() {
  const [entries, moved, frameworks, fleets] = await Promise.all([
    readScoreboard(),
    fallbacks(HOURS),
    readFrameworks(),
    readFleets(),
  ]);
  return (
    <EvalScoreboard
      entries={entries}
      fallbacks={moved}
      frameworks={frameworks}
      fleets={fleets}
    />
  );
}

export default function AdminEvalsPage() {
  return (
    <>
      <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
        Evals
      </h1>
      <p className="text-center text-muted-foreground md:text-left">
        How well WorkBot does on its test cases, from 0 to 1, in every recorded
        run.
      </p>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Scoreboard />
      </Suspense>
    </>
  );
}
