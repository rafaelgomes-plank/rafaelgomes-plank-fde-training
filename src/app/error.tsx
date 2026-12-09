"use client";

import { useEffect } from "react";
import Link from "next/link";
import { HouseIcon, RotateCwIcon } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";

export default function Error({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16">
      <title>Something went wrong | WorkBot</title>
      <div className="flex flex-col gap-4">
        <p className="font-mono text-sm text-muted-foreground">Error</p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Something went wrong
        </h1>
        <p className="text-lg leading-8 text-muted-foreground">
          This page couldn&apos;t load. Try again, or head back to the home
          page.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" onClick={() => retry()}>
          <RotateCwIcon data-icon="inline-start" />
          Try again
        </Button>
        <Link
          href="/"
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          <HouseIcon data-icon="inline-start" />
          Back to home
        </Link>
      </div>
    </main>
  );
}
