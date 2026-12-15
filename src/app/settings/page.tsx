import type { Metadata } from "next";
import { Suspense } from "react";

import { MemoryList, MemoryListSkeleton } from "@/components/memory-list";
import { listMemories } from "@/lib/memory";
import { visitorId } from "@/lib/visitor";

export const metadata: Metadata = {
  title: "Settings",
};

async function Memories() {
  const visitor = await visitorId();
  return <MemoryList memories={visitor ? await listMemories(visitor) : []} />;
}

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-264 flex-1 flex-col gap-9 px-6 pt-12 pb-14 sm:px-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="text-muted-foreground">
          See what WorkBot remembers about you, and make it forget.
        </p>
      </div>
      <Suspense fallback={<MemoryListSkeleton />}>
        <Memories />
      </Suspense>
    </main>
  );
}
