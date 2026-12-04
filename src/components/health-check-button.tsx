"use client";

import { useState } from "react";
import { ActivityIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type HealthResult =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "ok"; commit: string }
  | { state: "error" };

export function HealthCheckButton() {
  const [result, setResult] = useState<HealthResult>({ state: "idle" });

  async function check() {
    setResult({ state: "checking" });
    try {
      // The signal also aborts reading the body, so a stalled response fails too.
      const response = await fetch("/api/health", {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body: { status: string; commit: string } = await response.json();
      setResult(
        body.status === "ok"
          ? { state: "ok", commit: body.commit }
          : { state: "error" },
      );
    } catch {
      setResult({ state: "error" });
    }
  }

  return (
    <div className="flex items-center gap-3">
      <Button
        variant="outline"
        size="lg"
        onClick={check}
        disabled={result.state === "checking"}
      >
        <ActivityIcon data-icon="inline-start" />
        {result.state === "checking" ? "Checking…" : "Health check"}
      </Button>
      <span role="status" className="flex items-center gap-2 text-sm">
        {result.state === "ok" && (
          <>
            <Badge className="bg-success/10 text-success dark:bg-success/20">
              Healthy
            </Badge>
            <span className="text-muted-foreground">
              commit <code className="font-mono">{result.commit}</code>
            </span>
          </>
        )}
        {result.state === "error" && (
          <Badge variant="destructive">Unreachable</Badge>
        )}
      </span>
    </div>
  );
}
