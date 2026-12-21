import type { Metadata } from "next";
import { Suspense } from "react";

import { saveShares, saveVersion } from "@/app/admin/prompts/actions";
import { PromptVersions } from "@/components/prompt-versions";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRequestDate } from "@/lib/format-date";
import { allPrompts, MAX_NOTE, MAX_TEXT, NO_PROMPTS } from "@/lib/prompts";

export const metadata: Metadata = {
  title: "Prompts",
};

// Read on every visit, so a new split or version shows up.
async function Prompts() {
  const prompts = await allPrompts();
  if (prompts.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No prompts</EmptyTitle>
          <EmptyDescription>{NO_PROMPTS}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return prompts.map((versions) => (
    <PromptVersions
      key={versions[0].name}
      name={versions[0].name}
      versions={versions.map(({ version, note, createdAt, share, text }) => ({
        version,
        note,
        date: formatRequestDate(createdAt.toISOString()),
        share,
        text,
      }))}
      saveShares={saveShares}
      saveVersion={saveVersion}
      maxText={MAX_TEXT}
      maxNote={MAX_NOTE}
    />
  ));
}

export default function AdminPromptsPage() {
  return (
    <>
      <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
        Prompts
      </h1>
      <p className="text-center text-muted-foreground md:text-left">
        Each prompt&apos;s versions and how traffic is split between them. Each
        visitor keeps the same version while the split is unchanged; compare
        versions on Traces.
      </p>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Prompts />
      </Suspense>
    </>
  );
}
