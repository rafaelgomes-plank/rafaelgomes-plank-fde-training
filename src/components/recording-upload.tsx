"use client";

import { useRef } from "react";

import { usePageActions } from "@/components/investigation-scope";
import { PendingButton } from "@/components/pending-button";
import { TOO_LARGE } from "@/lib/recording-limits";

type RecordingUploadProps = {
  requestId: string;
  // The largest file the server takes, in bytes.
  maxBytes: number;
};

export function RecordingUpload({ requestId, maxBytes }: RecordingUploadProps) {
  const { investigation, upload, asking } = usePageActions();
  const input = useRef<HTMLInputElement>(null);

  // Choosing a file submits the form, so the pending state and the refresh work as for any form.
  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const field = event.currentTarget;
    const file = field.files?.[0];
    if (!file) return;
    if (file.size > maxBytes) {
      field.value = "";
      upload.refuse?.(TOO_LARGE);
      return;
    }
    upload.refuse?.(undefined);
    field.form?.requestSubmit();
  }

  return (
    <form action={upload.start}>
      <input type="hidden" name="id" value={requestId} />
      <input
        ref={input}
        type="file"
        name="recording"
        accept="video/*"
        hidden
        onChange={choose}
      />
      <PendingButton
        type="button"
        variant="outline"
        size="lg"
        busyLabel="Reading recording…"
        disabled={investigation.pending || asking}
        onClick={() => {
          upload.refuse?.(undefined);
          input.current?.click();
        }}
      >
        Attach recording
      </PendingButton>
    </form>
  );
}
