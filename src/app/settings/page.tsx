import type { Metadata } from "next";
import { Suspense } from "react";

import {
  DeploymentInfoCard,
  DeploymentInfoCardSkeleton,
} from "@/components/deployment-info-card";

export const metadata: Metadata = {
  title: "Settings",
};

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Suspense fallback={<DeploymentInfoCardSkeleton />}>
        <DeploymentInfoCard />
      </Suspense>
    </main>
  );
}
