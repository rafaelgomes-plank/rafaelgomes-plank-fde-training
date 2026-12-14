"use client";

import { getToolName } from "ai";
import { ChevronDownIcon } from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { ToolPart } from "@/lib/chat-message";
import type { ToolResult } from "@/lib/tools";
import { cn } from "@/lib/utils";

type Outcome = {
  label: "Running" | "Stopped" | "Done" | "Failed";
  // The output or the error, once the call ends.
  text?: string;
};

function outcome(part: ToolPart, active: boolean): Outcome {
  if (part.state === "output-error") {
    return { label: "Failed", text: part.errorText };
  }
  if (part.state !== "output-available") {
    return { label: active ? "Running" : "Stopped" };
  }
  // Saved conversations are only lightly checked, so the shape isn't certain.
  const result = part.output as Partial<
    Extract<ToolResult, { ok: true }> & { error: string }
  > | null;
  if (result?.ok === true) {
    return { label: "Done", text: String(result.output) };
  }
  return {
    label: "Failed",
    text: String(result?.error ?? "The result can't be shown."),
  };
}

function inputText(input: unknown): string {
  if (typeof input !== "object" || input === null) return "";
  const values = Object.values(input);
  if (values.length === 1 && typeof values[0] !== "object") {
    return String(values[0]);
  }
  return JSON.stringify(input);
}

type ToolCallProps = {
  part: ToolPart;
  // The reply is still streaming, so a call without a result is running.
  active: boolean;
};

export function ToolCall({ part, active }: ToolCallProps) {
  const { label, text } = outcome(part, active);
  const input = inputText(part.input);

  return (
    <Collapsible defaultOpen className="rounded-lg border text-sm">
      <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="font-semibold">{getToolName(part)}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {input}
        </span>
        <span
          className={cn(
            "text-xs text-muted-foreground",
            label === "Running" && "animate-pulse",
            label === "Failed" && "text-destructive",
          )}
        >
          {label}
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className="size-4 text-muted-foreground transition-transform group-data-panel-open:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <pre
          className={cn(
            "max-h-64 overflow-auto border-t px-3 py-2 font-mono text-xs whitespace-pre-wrap wrap-anywhere",
            text === undefined && "text-muted-foreground",
            label === "Failed" && "text-destructive",
          )}
        >
          {text ?? input}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  );
}
