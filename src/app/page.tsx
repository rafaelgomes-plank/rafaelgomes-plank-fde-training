import type { Metadata } from "next";
import Link from "next/link";
import { SettingsIcon } from "lucide-react";

import { HealthCheckButton } from "@/components/health-check-button";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "WorkBot",
  description:
    "An AI assistant and workflow engine for a company's employees and customers.",
};

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16">
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">WorkBot</h1>
        <p className="text-lg leading-8 text-muted-foreground">
          WorkBot is an AI assistant and workflow engine for your company.
          Employees use it on the web, in Slack and by voice to find answers and
          get work done from the company&apos;s knowledge base and policies.
          Customers reach it on WhatsApp, SMS and iMessage for information and
          help. Every answer cites its sources, every change in your CRM,
          ticketing or ERP waits for approval, and anything it can&apos;t
          resolve goes to a person with the full context.
        </p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Link
          href="/settings"
          className={buttonVariants({ size: "lg", className: "self-start" })}
        >
          <SettingsIcon data-icon="inline-start" />
          Settings
        </Link>
        <HealthCheckButton />
      </div>
    </main>
  );
}
