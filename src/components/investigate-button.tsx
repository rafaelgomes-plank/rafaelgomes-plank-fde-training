"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

type InvestigateButtonProps = {
  // The request already has a report.
  again: boolean;
};

export function InvestigateButton({ again }: InvestigateButtonProps) {
  const { pending } = useFormStatus();

  if (pending) {
    return (
      <Button type="submit" variant="outline" size="lg" disabled>
        <LoaderCircleIcon
          aria-hidden="true"
          data-icon="inline-start"
          className="animate-spin"
        />
        Investigating…
      </Button>
    );
  }
  return (
    <Button type="submit" variant="outline" size="lg">
      {again ? "Investigate again" : "Investigate"}
    </Button>
  );
}
