import Link from "next/link";

import { PolicyUpdated } from "@/components/policy-updated";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type PolicySummary = {
  slug: string;
  title: string;
  summary: string;
  updated: string;
};

export function PolicyList({ policies }: { policies: PolicySummary[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {policies.map(({ slug, title, summary, updated }) => (
        <li key={slug} className="flex">
          <Link
            href={`/policies/${slug}`}
            className="flex flex-1 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Card className="flex-1 transition-colors hover:bg-muted/50">
              <CardHeader className="gap-2">
                <CardTitle className="font-semibold">{title}</CardTitle>
                <CardDescription>{summary}</CardDescription>
                <PolicyUpdated updated={updated} />
              </CardHeader>
            </Card>
          </Link>
        </li>
      ))}
    </ul>
  );
}
