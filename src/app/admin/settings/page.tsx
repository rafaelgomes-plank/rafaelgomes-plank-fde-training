import type { Metadata } from "next";
import { Suspense } from "react";

import {
  DeploymentInfoCard,
  DeploymentInfoCardSkeleton,
} from "@/components/deployment-info-card";

export const metadata: Metadata = {
  title: "Settings",
};

// The admin layout provides the <main> landmark and the side navigation.
export default function AdminSettingsPage() {
  return (
    <>
      <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
        Settings
      </h1>
      <Suspense fallback={<DeploymentInfoCardSkeleton />}>
        <DeploymentInfoCard />
      </Suspense>
    </>
  );
}
