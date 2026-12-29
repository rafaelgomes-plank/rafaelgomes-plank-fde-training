"use client";

import { type Spec, useUIStream } from "@json-render/react";
import {
  ArrowUpRightIcon,
  CircleAlertIcon,
  LoaderCircleIcon,
  PlusIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import { type SubmitEvent, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { customer } from "@/lib/customer";
import { isEqual, isPage } from "@/lib/generated-page";

const loadGeneratedUI = () =>
  import("@/components/generated-ui").then((module) => module.GeneratedUI);
const GeneratedUI = dynamic(loadGeneratedUI);

const EXAMPLES = [
  {
    title: "Dashboard",
    prompt:
      "Show an operations dashboard with requests by status, team and priority",
  },
  {
    title: "Intake form",
    prompt: `A form to log a vendor onboarding request for the ${customer.filing.invoice} team`,
  },
  { title: "Timeline", prompt: "Show a timeline of the latest requests" },
] as const;

type Outcome = "done" | "no-page" | "unchanged" | "error";

function Examples({ onPick }: { onPick(prompt: string): void }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">Try an example</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {EXAMPLES.map(({ title, prompt }) => (
          <button
            key={title}
            type="button"
            onClick={() => onPick(prompt)}
            className="flex flex-col gap-1.5 rounded-xl border bg-card p-4 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="flex items-center justify-between font-medium">
              {title}
              <ArrowUpRightIcon aria-hidden="true" className="size-4" />
            </span>
            <span className="text-muted-foreground">{prompt}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function TryAgain({
  title,
  children,
  onRetry,
}: {
  title: string;
  children: React.ReactNode;
  onRetry(): void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-card p-4"
    >
      <CircleAlertIcon
        aria-hidden="true"
        className="size-5 shrink-0 text-destructive"
      />
      <div className="min-w-0 flex-1 text-sm">
        <p className="text-base font-semibold">{title}</p>
        <p className="text-muted-foreground">{children}</p>
      </div>
      <Button type="button" variant="outline" size="lg" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

function OutcomeMessage({
  outcome,
  onRetry,
}: {
  outcome: Outcome | null;
  onRetry(): void;
}) {
  if (outcome === "no-page") {
    return (
      <TryAgain title="No page came back" onRetry={onRetry}>
        Your prompt is still here. Try generating the page again.
      </TryAgain>
    );
  }
  if (outcome === "error") {
    return (
      <TryAgain title="Something went wrong" onRetry={onRetry}>
        WorkBot couldn&apos;t finish this page.
      </TryAgain>
    );
  }
  if (outcome === "unchanged") {
    return (
      <p role="status" className="rounded-xl border bg-card p-4 text-sm">
        Nothing changed. Try describing it another way.
      </p>
    );
  }
  return null;
}

export function Generator() {
  const [input, setInput] = useState("");
  const [sent, setSent] = useState("");
  // The last complete page. A failed change goes back to it.
  const [page, setPage] = useState<Spec | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const box = useRef<HTMLTextAreaElement>(null);

  const { spec, isStreaming, send, clear } = useUIStream({
    api: "/api/generate",
    onComplete: finish,
    onError: () => setOutcome("error"),
  });

  // The box is disabled while generating, which drops the keyboard focus.
  useEffect(() => {
    if (isStreaming || !sent) return;
    if (document.activeElement === document.body) box.current?.focus();
  }, [isStreaming, sent]);

  function finish(result: Spec) {
    if (!isPage(result)) return setOutcome("no-page");
    if (page && isEqual(page, result)) return setOutcome("unchanged");
    setOutcome("done");
    setPage(result);
    setInput("");
  }

  function generate(prompt: string) {
    // Loads while the model answers, so the page shows as soon as it arrives.
    void loadGeneratedUI();
    setInput(prompt);
    setSent(prompt);
    setOutcome(null);
    // A copy, because the stream's patches change nested values in place.
    void send(prompt, page ? { previousSpec: structuredClone(page) } : {});
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const prompt = input.trim();
    if (prompt && !isStreaming) generate(prompt);
  }

  function startOver() {
    clear();
    setPage(null);
    setInput("");
    setOutcome(null);
  }

  const streamed = isStreaming && isPage(spec) ? spec : null;
  const shown = streamed ?? page;
  const changing = page !== null;

  return (
    <>
      <div className="flex flex-col gap-4">
        <form
          onSubmit={submit}
          className="flex flex-col gap-3 rounded-xl border bg-card p-5"
        >
          <Field>
            <FieldLabel htmlFor="prompt" className="font-semibold">
              {changing ? "Describe a change" : "Describe the page you need"}
            </FieldLabel>
            <Textarea
              ref={box}
              id="prompt"
              value={input}
              disabled={isStreaming}
              onChange={(event) => setInput(event.target.value)}
              placeholder={
                changing
                  ? "e.g., Add a breakdown by priority"
                  : "e.g., Summarize this week’s requests by team"
              }
              className="min-h-20 px-3 py-2.5"
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              size="lg"
              disabled={isStreaming || !input.trim()}
              className="px-3.5"
            >
              {isStreaming && (
                <LoaderCircleIcon aria-hidden="true" className="animate-spin" />
              )}
              {isStreaming && "Generating…"}
              {!isStreaming && (changing ? "Update page" : "Generate")}
            </Button>
            {changing && !isStreaming && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={startOver}
                className="px-3.5"
              >
                <PlusIcon aria-hidden="true" />
                New page
              </Button>
            )}
          </div>
        </form>
        {!changing && !isStreaming && !outcome && (
          <Examples onPick={generate} />
        )}
      </div>
      <OutcomeMessage outcome={outcome} onRetry={() => generate(sent)} />
      {shown && (
        <GeneratedUI
          spec={shown}
          loading={isStreaming}
          failed={outcome === "error" || outcome === "no-page"}
        />
      )}
    </>
  );
}
