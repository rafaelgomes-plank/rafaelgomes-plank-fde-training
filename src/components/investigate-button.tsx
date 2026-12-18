"use client";

import { PendingButton } from "@/components/pending-button";

type InvestigateButtonProps = {
  // The request already has a report.
  again: boolean;
  disabled?: boolean;
};

export function InvestigateButton({ again, disabled }: InvestigateButtonProps) {
  return (
    <PendingButton
      type="submit"
      variant="outline"
      size="lg"
      busyLabel="Investigating…"
      disabled={disabled}
    >
      {again ? "Investigate again" : "Investigate"}
    </PendingButton>
  );
}
