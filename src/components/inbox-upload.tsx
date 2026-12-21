"use client";

import { useActionState, useState } from "react";

import { FileUpload } from "@/components/file-upload";
import {
  batchProblem,
  DOCUMENT_ACCEPT,
  type DocumentState,
} from "@/lib/document-limits";

type InboxUploadProps = {
  action: (state: DocumentState, formData: FormData) => Promise<DocumentState>;
};

export function InboxUpload({ action }: InboxUploadProps) {
  const [state, submit, pending] = useActionState(action, {});
  // A batch the browser refused before sending it.
  const [refused, setRefused] = useState<string>();
  // The result whose sentence was cleared, so it doesn't come back.
  const [dismissed, setDismissed] = useState<DocumentState>();
  const problem = refused ?? (dismissed === state ? undefined : state.problem);

  return (
    <div className="flex flex-col items-start gap-3">
      <FileUpload
        action={submit}
        name="documents"
        accept={DOCUMENT_ACCEPT}
        multiple
        label="Upload documents"
        busyLabel="Uploading…"
        check={batchProblem}
        onRefuse={(next) => {
          setRefused(next);
          setDismissed(state);
        }}
      />
      <p aria-live="polite" className="text-sm text-destructive empty:hidden">
        {pending ? null : problem}
      </p>
    </div>
  );
}
