import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Overview",
};

export default function AdminOverviewPage() {
  return (
    <h1 className="text-center text-3xl font-semibold tracking-tight md:text-left">
      Overview
    </h1>
  );
}
