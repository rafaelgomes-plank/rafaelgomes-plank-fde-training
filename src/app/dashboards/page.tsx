import type { Metadata } from "next";

import { Generator } from "@/components/generator";

export const metadata: Metadata = { title: "Dashboards" };

export default function DashboardsPage() {
  return (
    <main className="mx-auto flex w-full max-w-264 flex-1 flex-col gap-6 px-6 pt-12 pb-14 sm:px-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Dashboards</h1>
        <p className="text-muted-foreground">
          Describe a page and WorkBot builds it from your requests.
        </p>
      </div>
      <Generator />
    </main>
  );
}
