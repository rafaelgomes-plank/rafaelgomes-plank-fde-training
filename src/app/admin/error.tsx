"use client";

import { useEffect } from "react";
import { RotateCwIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

// The admin layout stays around this, with its navigation and <main>.
export default function AdminError({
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
    <div className="flex flex-col items-start gap-4">
      <title>Something went wrong | WorkBot</title>
      <h1 className="text-3xl font-semibold tracking-tight">
        Something went wrong
      </h1>
      <p className="text-muted-foreground">This page couldn&apos;t load.</p>
      <Button size="lg" onClick={() => retry()}>
        <RotateCwIcon data-icon="inline-start" />
        Try again
      </Button>
    </div>
  );
}
