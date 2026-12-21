import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatRequestDate } from "@/lib/format-date";
import type { TraceSummary as Summary } from "@/lib/tracing";

export const NO_TRACES = "No model calls in the last 24 hours.";

const usd = (dollars: number) => `$${dollars.toFixed(4)}`;
const ms = (value: number) => `${Math.round(value)} ms`;
const count = (value: number) => value.toLocaleString("en-US");

function Totals({ summary }: { summary: Summary }) {
  const totals = [
    ["Calls", count(summary.calls)],
    ["Errors", count(summary.errors)],
    ["Spend", usd(summary.dollars)],
    ["Cached tokens", count(summary.cached)],
    ["p50 latency", ms(summary.p50)],
    ["p95 latency", ms(summary.p95)],
  ];
  return (
    <ul className="grid gap-4 sm:grid-cols-3">
      {totals.map(([label, value]) => (
        <li key={label}>
          <Card>
            <CardHeader>
              <CardTitle className="text-muted-foreground">{label}</CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-semibold tabular-nums">
              {value}
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Tenants({ summary }: { summary: Summary }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Tenant</TableHead>
          <TableHead className="text-right">Calls</TableHead>
          <TableHead className="text-right">Spend</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {summary.tenants.map((row) => (
          <TableRow key={row.tenant}>
            <TableCell className="font-mono">{row.tenant}</TableCell>
            <TableCell className="text-right tabular-nums">
              {count(row.calls)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {usd(row.dollars)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Prompts({ summary }: { summary: Summary }) {
  if (summary.prompts.length === 0) {
    return (
      <p className="text-muted-foreground">No calls named a prompt version.</p>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Prompt</TableHead>
          <TableHead className="text-right">Calls</TableHead>
          <TableHead className="text-right">Spend</TableHead>
          <TableHead className="text-right">p50</TableHead>
          <TableHead className="text-right">p95</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {summary.prompts.map((row) => (
          <TableRow key={row.prompt}>
            <TableCell className="font-mono">{row.prompt}</TableCell>
            <TableCell className="text-right tabular-nums">
              {count(row.calls)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {usd(row.dollars)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {ms(row.p50)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {ms(row.p95)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Latest({ summary }: { summary: Summary }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Time</TableHead>
          <TableHead>Tenant</TableHead>
          <TableHead>Name</TableHead>
          <TableHead>Model</TableHead>
          <TableHead className="text-right">In</TableHead>
          <TableHead className="text-right">Out</TableHead>
          <TableHead className="text-right">Cached</TableHead>
          <TableHead className="text-right">Spend</TableHead>
          <TableHead className="text-right">Time taken</TableHead>
          <TableHead>Result</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {summary.latest.map((row, i) => (
          <TableRow key={i}>
            <TableCell>{formatRequestDate(row.at.toISOString())}</TableCell>
            <TableCell className="font-mono">{row.tenant}</TableCell>
            <TableCell>{row.name}</TableCell>
            <TableCell className="font-mono">{row.model}</TableCell>
            <TableCell className="text-right tabular-nums">
              {count(row.input)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {count(row.output)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {count(row.cached)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {usd(row.dollars)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {ms(row.ms)}
            </TableCell>
            <TableCell>
              {row.ok ? (
                <Badge variant="secondary">OK</Badge>
              ) : (
                <Badge variant="destructive" title={row.error ?? undefined}>
                  Failed
                </Badge>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function TraceSummary({ summary }: { summary: Summary }) {
  if (summary.calls === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No traces</EmptyTitle>
          <EmptyDescription>{NO_TRACES}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <>
      <Totals summary={summary} />
      <Section id="spend-by-tenant" title="Spend by tenant">
        <Tenants summary={summary} />
      </Section>
      <Section id="spend-by-prompt" title="Spend and latency by prompt version">
        <Prompts summary={summary} />
      </Section>
      <Section id="latest-calls" title="Latest calls">
        <Latest summary={summary} />
      </Section>
    </>
  );
}
