"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useState } from "react";

import { FileUpload } from "@/components/file-upload";
import {
  DOCUMENT_ACCEPT,
  type DocumentState,
  fileProblem,
} from "@/lib/document-limits";

type DocumentUploadProps = {
  action: (state: DocumentState, formData: FormData) => Promise<DocumentState>;
};

const LOST_CONNECTION =
  "Something went wrong. Check your connection and try again.";

export function DocumentUpload({ action }: DocumentUploadProps) {
  const [state, submit, pending] = useActionState(
    async (previous: DocumentState, formData: FormData) => {
      try {
        return await action(previous, formData);
      } catch (error) {
        // The success redirect arrives as a rejection too.
        unstable_rethrow(error);
        return { problem: LOST_CONNECTION };
      }
    },
    {},
  );
  // A file the browser refused before sending it.
  const [refused, setRefused] = useState<string>();
  // The result whose sentence was cleared, so it doesn't come back.
  const [dismissed, setDismissed] = useState<DocumentState>();
  const problem = refused ?? (dismissed === state ? undefined : state.problem);

  return (
    <div className="flex flex-col items-start gap-3">
      <FileUpload
        action={submit}
        name="document"
        accept={DOCUMENT_ACCEPT}
        label="File it from a document"
        busyLabel="Reading document…"
        check={([file]) => fileProblem(file)}
        onRefuse={(next) => {
          setRefused(next);
          setDismissed(state);
        }}
      />
      {/* Announced when it appears, since reading a document can take a minute. */}
      <p aria-live="polite" className="text-sm text-destructive empty:hidden">
        {pending ? null : problem}
      </p>
    </div>
  );
}
