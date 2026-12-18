"use client";

import { useRef } from "react";

import { PendingButton } from "@/components/pending-button";

type FileUploadProps = {
  action?: (formData: FormData) => void;
  // The form field the file is sent under.
  name: string;
  accept: string;
  label: string;
  busyLabel: string;
  // Why a chosen file can't be sent, checked before it is.
  check?: (file: File) => string | undefined;
  // Gets the refused file's problem, or undefined to clear it.
  onRefuse?: (problem?: string) => void;
  disabled?: boolean;
  // Hidden fields sent with the file.
  children?: React.ReactNode;
};

export function FileUpload({
  action,
  name,
  accept,
  label,
  busyLabel,
  check,
  onRefuse,
  disabled,
  children,
}: FileUploadProps) {
  const input = useRef<HTMLInputElement>(null);

  // Choosing a file submits the form, so the pending state works as for any form.
  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const field = event.currentTarget;
    const file = field.files?.[0];
    if (!file) return;
    const problem = check?.(file);
    if (problem) {
      field.value = "";
      onRefuse?.(problem);
      return;
    }
    onRefuse?.(undefined);
    field.form?.requestSubmit();
  }

  return (
    <form action={action}>
      {children}
      <input
        ref={input}
        type="file"
        name={name}
        accept={accept}
        hidden
        onChange={choose}
      />
      <PendingButton
        type="button"
        variant="outline"
        size="lg"
        busyLabel={busyLabel}
        disabled={disabled}
        onClick={() => {
          onRefuse?.(undefined);
          input.current?.click();
        }}
      >
        {label}
      </PendingButton>
    </form>
  );
}
