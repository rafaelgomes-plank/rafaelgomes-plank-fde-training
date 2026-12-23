import Markdown, { type Components } from "react-markdown";

import {
  InvestigateForm,
  InvestigationProblem,
} from "@/components/investigation-scope";
import { markdownElements } from "@/components/markdown-elements";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRequestDate } from "@/lib/format-date";
import type { Report } from "@/lib/reports";

const reportElements: Components = {
  ...markdownElements,
  // A page the agents read could put a tracking image in the report.
  img: ({ alt }) => alt,
  // A link could hide a phishing address behind its text.
  a: ({ href, children }) => (
    <>
      {children} ({href})
    </>
  ),
};

function findingsCount(count: number): string {
  return count === 1 ? "1 finding" : `${count} findings`;
}

// Most runs cost a few cents, so two decimals would hide the difference.
function formatCost(dollars: number): string {
  return `$${dollars.toFixed(4)}`;
}

function ReportSummary({ report }: { report: Report }) {
  return (
    <CardDescription>
      <time dateTime={report.createdAt}>
        {formatRequestDate(report.createdAt)}
      </time>
      {` · ${findingsCount(report.findings.length)} · ${formatCost(report.dollars)}`}
    </CardDescription>
  );
}

function ReportBody({ report }: { report?: Report }) {
  if (!report) return <p className="text-muted-foreground">No research yet.</p>;
  return (
    <div className="flex flex-col gap-4 leading-7 wrap-anywhere">
      {/* Keeps unsafe addresses too: they're only shown as text. */}
      <Markdown components={reportElements} urlTransform={(url) => url}>
        {report.report}
      </Markdown>
    </div>
  );
}

type ResearchSectionProps = {
  requestId: string;
  // The latest one.
  report?: Report;
};

export function ResearchSection({ requestId, report }: ResearchSectionProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Research</CardTitle>
        {report && <ReportSummary report={report} />}
        <CardAction>
          <InvestigateForm requestId={requestId} again={Boolean(report)} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {/* Announced when it appears, since a run can take minutes. */}
        <div aria-live="polite" className="empty:hidden">
          <InvestigationProblem />
        </div>
        <ReportBody report={report} />
      </CardContent>
    </Card>
  );
}

export function ResearchSectionSkeleton() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Research</CardTitle>
        <CardAction>
          <Skeleton className="h-9 w-28 rounded-lg" />
        </CardAction>
      </CardHeader>
      <CardContent>
        <Skeleton className="h-5 w-2/3" />
      </CardContent>
    </Card>
  );
}
