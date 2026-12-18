"use client";

import { createContext, use, useActionState, useState } from "react";

import {
  attachRecording,
  investigateRequest,
} from "@/app/requests/[id]/actions";
import { InvestigateButton } from "@/components/investigate-button";
import { Notice } from "@/components/notice";

type PageAction = {
  problem?: string;
  pending: boolean;
  start?: (formData: FormData) => void;
};

type PageActions = {
  investigation: PageAction;
  upload: PageAction & { refuse?: (problem?: string) => void };
};

const PageActionsContext = createContext<PageActions>({
  investigation: { pending: false },
  upload: { pending: false },
});

export function usePageActions(): PageActions {
  return use(PageActionsContext);
}

// Next.js runs a tab's actions one at a time, so a press during another would wait for it.
export function useBusy(): boolean {
  const { investigation, upload } = usePageActions();
  return investigation.pending || upload.pending;
}

// Shares one page's investigation and upload between its sections and its other actions.
export function InvestigationScope({
  children,
}: {
  children: React.ReactNode;
}) {
  const [investigation, investigate, investigating] = useActionState(
    investigateRequest,
    {},
  );
  const [upload, attach, uploading] = useActionState(attachRecording, {});
  // A file the browser refused before sending it.
  const [refused, refuse] = useState<string>();
  return (
    <PageActionsContext
      value={{
        investigation: {
          problem: investigation.problem,
          pending: investigating,
          start: investigate,
        },
        upload: {
          problem: refused ?? upload.problem,
          pending: uploading,
          start: attach,
          refuse,
        },
      }}
    >
      {children}
    </PageActionsContext>
  );
}

export function DisabledWhileBusy({ children }: { children: React.ReactNode }) {
  const busy = useBusy();
  return (
    <fieldset disabled={busy} className="contents">
      {children}
    </fieldset>
  );
}

export function InvestigateForm({
  requestId,
  again,
}: {
  requestId: string;
  again: boolean;
}) {
  const { investigation, upload } = usePageActions();
  return (
    <form action={investigation.start}>
      <input type="hidden" name="id" value={requestId} />
      <InvestigateButton again={again} disabled={upload.pending} />
    </form>
  );
}

export function InvestigationProblem() {
  const { problem, pending } = usePageActions().investigation;
  if (!problem || pending) return null;
  return (
    <Notice variant="destructive" title="No new report">
      {problem}
    </Notice>
  );
}

export function RecordingProblem() {
  const { problem, pending } = usePageActions().upload;
  if (!problem || pending) return null;
  return (
    <Notice variant="destructive" title="No recording added">
      {problem}
    </Notice>
  );
}
