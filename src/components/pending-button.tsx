"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

type PendingButtonProps = Omit<
  React.ComponentProps<typeof Button>,
  "children"
> & {
  children: React.ReactNode;
  // Shown with a spinner while the button's form runs.
  busyLabel: string;
};

export function PendingButton({
  children,
  busyLabel,
  disabled,
  ...props
}: PendingButtonProps) {
  const { pending } = useFormStatus();

  if (pending) {
    return (
      <Button {...props} disabled>
        <LoaderCircleIcon
          aria-hidden="true"
          data-icon="inline-start"
          className="animate-spin"
        />
        {busyLabel}
      </Button>
    );
  }
  return (
    <Button {...props} disabled={disabled}>
      {children}
    </Button>
  );
}
