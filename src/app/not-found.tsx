import type { Metadata } from "next";
import Link from "next/link";
import { HouseIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16">
      <div className="flex flex-col gap-4">
        <p className="font-mono text-sm text-muted-foreground">404</p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Page not found
        </h1>
        <p className="text-lg leading-8 text-muted-foreground">
          The page you&apos;re looking for doesn&apos;t exist or has moved.
          Check the address, or head back to the home page.
        </p>
      </div>
      <Link
        href="/"
        className={buttonVariants({ size: "lg", className: "self-start" })}
      >
        <HouseIcon data-icon="inline-start" />
        Back to home
      </Link>
    </main>
  );
}
