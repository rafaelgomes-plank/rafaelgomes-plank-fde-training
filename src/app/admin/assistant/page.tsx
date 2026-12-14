import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminAssistant } from "@/components/admin-assistant";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Assistant",
};

// The message box, at the bottom of the panel.
function AdminAssistantSkeleton() {
  return (
    <div className="flex-1 self-end border-t">
      <div className="mx-auto flex w-full max-w-2xl items-end gap-3 px-6 py-4">
        <Skeleton className="h-9 flex-1" />
        <Skeleton className="h-9 w-14" />
      </div>
    </div>
  );
}

export default function AdminAssistantPage() {
  return (
    <>
      <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
        Assistant
      </h1>
      <div className="flex h-[70svh] min-h-96 overflow-hidden rounded-xl border">
        <Suspense fallback={<AdminAssistantSkeleton />}>
          <AdminAssistant />
        </Suspense>
      </div>
    </>
  );
}
