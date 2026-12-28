import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatRequestDate } from "@/lib/format-date";
import { type Entry, type Fleets, margin } from "@/lib/scoreboard";
import type { Fallback } from "@/lib/tracing";

const TASKS = { chat: "Chat", extract: "Extraction", triage: "Triage" };

const SPARKLINE_RUNS = 20;
const STEP = 8;
const HEIGHT = 40;
// Room for the last run's dot.
const PAD = 4;

// The full scale from 0 to 1, so that noise doesn't look like a trend.
function Sparkline({ means }: { means: number[] }) {
  const points = means.map((mean, i) => [
    PAD + (SPARKLINE_RUNS - means.length + i) * STEP,
    PAD + (1 - mean) * HEIGHT,
  ]);
  const [x, y] = points[points.length - 1];
  return (
    <svg
      role="img"
      aria-label={`Means of the last ${means.length} runs, from 0 to 1`}
      width={(SPARKLINE_RUNS - 1) * STEP + 2 * PAD}
      height={HEIGHT + 2 * PAD}
      className="text-foreground"
    >
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <circle cx={x} cy={y} r={PAD} fill="currentColor" />
    </svg>
  );
}

function Section({
  title,
  empty,
  head,
  rows,
  children,
}: {
  title: string;
  empty: string;
  head: string[];
  rows: (string | number)[][];
  children?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
      {rows.length === 0 ? (
        <p className="text-muted-foreground">{empty}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {head.map((label) => (
                <TableHead key={label}>{label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, i) => (
              <TableRow key={i}>
                {row.map((value, j) => (
                  <TableCell key={j} className="tabular-nums">
                    {value}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

export function EvalScoreboard({
  entries,
  fallbacks,
  frameworks: [frameworkHead = [], ...frameworks],
  fleets,
}: {
  entries: Entry[];
  fallbacks: Fallback[];
  frameworks: string[][];
  fleets: Fleets;
}) {
  return (
    <>
      {Object.entries(TASKS).map(([task, title]) => {
        const runs = entries.filter((entry) => entry.task === task);
        return (
          <Section
            key={task}
            title={title}
            empty="No recorded runs."
            head={[
              ...["Date", "Mean", "95% margin", "Scores", "Hard failures"],
              ...["Commit", "Route", "Prompt"],
            ]}
            rows={runs
              .toReversed()
              .map((run) => [
                formatRequestDate(run.date),
                run.mean.toFixed(2),
                `±${margin(run).toFixed(2)}`,
                run.scores,
                run.hardFailures,
                run.commit,
                run.route,
                run.prompt ?? "–",
              ])}
          >
            {runs.length > 0 && (
              <Sparkline
                means={runs.slice(-SPARKLINE_RUNS).map(({ mean }) => mean)}
              />
            )}
          </Section>
        );
      })}
      <Section
        title="Fallbacks in the last 24 hours"
        empty="No call moved to another model."
        head={["Model that failed", "Model that answered", "Calls"]}
        rows={fallbacks.map(({ stoodInFor, model, calls }) => [
          stoodInFor,
          model,
          calls,
        ])}
      />
      <Section
        title="Frameworks"
        empty="No comparison of the frameworks."
        head={frameworkHead}
        rows={frameworks}
      />
      <Section
        title="Fleet"
        empty="No fleet has reported."
        head={[
          ...["Branch", "Merged", "Merges per hour", "Reverts"],
          ...["Median minutes to merge", "p90 minutes to merge"],
        ]}
        rows={Object.entries(fleets).map(([branch, fleet]) => [
          branch,
          `${fleet.merged} of ${fleet.tasks}`,
          fleet.mergesPerHour,
          fleet.reverts,
          fleet.medianMinutes,
          fleet.p90Minutes,
        ])}
      />
    </>
  );
}
