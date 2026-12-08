import type { Metadata } from "next";

import { PolicyList } from "@/components/policy-list";
import { listPolicies } from "@/lib/policies";

export const metadata: Metadata = {
  title: "Policies",
};

export default function PoliciesPage() {
  return (
    <main className="mx-auto flex w-full max-w-264 flex-1 flex-col gap-9 px-6 pt-12 pb-14 sm:px-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Policies</h1>
        <p className="text-muted-foreground">Read the rules WorkBot follows.</p>
      </div>
      <PolicyList policies={listPolicies()} />
    </main>
  );
}
