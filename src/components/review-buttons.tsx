"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";

type ReviewButtonsProps = {
  id: string;
  review: (id: string, decision: string) => Promise<void>;
};

// Hidden after the reviewer's click; the row's status changes on reload.
export function ReviewButtons({ id, review }: ReviewButtonsProps) {
  const [sent, setSent] = useState(false);
  const [, startTransition] = useTransition();

  if (sent) return null;

  function decide(decision: "approved" | "rejected") {
    setSent(true);
    startTransition(() => review(id, decision));
  }

  return (
    <div className="flex gap-2">
      <Button size="sm" onClick={() => decide("approved")}>
        Approve
      </Button>
      <Button size="sm" variant="outline" onClick={() => decide("rejected")}>
        Reject
      </Button>
    </div>
  );
}
