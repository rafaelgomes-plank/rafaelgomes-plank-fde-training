import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminAssistant } from "@/components/admin-assistant";

export const metadata: Metadata = {
  title: "Assistant",
};

export default function AdminAssistantPage() {
  return (
    <>
      <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
        Assistant
      </h1>
      <div className="flex h-[70svh] min-h-96 overflow-hidden rounded-xl border">
        <Suspense>
          <AdminAssistant />
        </Suspense>
      </div>
    </>
  );
}
