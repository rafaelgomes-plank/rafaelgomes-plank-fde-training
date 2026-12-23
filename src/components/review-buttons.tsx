"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";

type ReviewButtonsProps = {
  id: string;
  review: (id: string, decision: string) => Promise<void>;
};

// Hidden after the reviewer's click, unless the review fails; the row's status
// changes on reload.
export function ReviewButtons({ id, review }: ReviewButtonsProps) {
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  const [, startTransition] = useTransition();

  if (sent) return null;

  function decide(decision: "approved" | "rejected") {
    setSent(true);
    setFailed(false);
    startTransition(async () => {
      try {
        await review(id, decision);
      } catch {
        setSent(false);
        setFailed(true);
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={() => decide("approved")}>
        Approve
      </Button>
      <Button size="sm" variant="outline" onClick={() => decide("rejected")}>
        Reject
      </Button>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          Your review wasn&apos;t sent. Try again.
        </p>
      )}
    </div>
  );
}
