"use client";

import {
  createContext,
  use,
  useActionState,
  useCallback,
  useMemo,
  useState,
} from "react";

import {
  attachRecording,
  investigateRequest,
} from "@/app/requests/[id]/actions";
import { InvestigateButton } from "@/components/investigate-button";
import { Notice } from "@/components/notice";
import type { AttachState } from "@/lib/recording-attachment";
import type { InvestigationState } from "@/lib/request-investigation";

type PageAction = {
  problem?: string;
  pending: boolean;
  start?: (formData: FormData) => void;
};

type PageActions = {
  investigation: PageAction;
  upload: PageAction & { refuse?: (problem?: string) => void };
  // A question about a recording is being answered.
  asking: boolean;
  setAsking?: (asking: boolean) => void;
};

const PageActionsContext = createContext<PageActions>({
  investigation: { pending: false },
  upload: { pending: false },
  asking: false,
});

export function usePageActions(): PageActions {
  return use(PageActionsContext);
}

// Next.js runs a tab's actions one at a time, so a press during another would wait for it.
export function useBusy(): boolean {
  const { investigation, upload, asking } = usePageActions();
  return investigation.pending || upload.pending || asking;
}

// A rejected action would replace the page with the error page.
function keepPage<State extends { problem?: string }>(
  action: (state: State, formData: FormData) => Promise<State>,
) {
  return async (state: State, formData: FormData) => {
    try {
      return await action(state, formData);
    } catch {
      return {
        problem: "Something went wrong. Check your connection and try again.",
      } as State;
    }
  };
}

// Each action is looked up only when it runs, so a test can mock just the one it uses.
const investigateOrSay = keepPage<InvestigationState>((state, formData) =>
  investigateRequest(state, formData),
);
const attachOrSay = keepPage<AttachState>((state, formData) =>
  attachRecording(state, formData),
);

// Shares one page's investigation and upload between its sections and its other actions.
export function InvestigationScope({
  children,
}: {
  children: React.ReactNode;
}) {
  const [investigation, investigate, investigating] = useActionState(
    investigateOrSay,
    {},
  );
  const [upload, attach, uploading] = useActionState(attachOrSay, {});
  // A file the browser refused before sending it.
  const [refused, setRefused] = useState<string>();
  // The upload result whose sentence was cleared, so it doesn't come back.
  const [dismissed, setDismissed] = useState<typeof upload>();
  const [asking, setAsking] = useState(false);

  const refuse = useCallback(
    (problem?: string) => {
      setRefused(problem);
      setDismissed(upload);
    },
    [upload],
  );
  const uploadProblem = dismissed === upload ? undefined : upload.problem;

  const value = useMemo(
    () => ({
      investigation: {
        problem: investigation.problem,
        pending: investigating,
        start: investigate,
      },
      upload: {
        problem: refused ?? uploadProblem,
        pending: uploading,
        start: attach,
        refuse,
      },
      asking,
      setAsking,
    }),
    [
      investigation.problem,
      investigating,
      investigate,
      refused,
      uploadProblem,
      uploading,
      attach,
      refuse,
      asking,
    ],
  );
  return <PageActionsContext value={value}>{children}</PageActionsContext>;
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
  const { investigation, upload, asking } = usePageActions();
  return (
    // Starting an investigation clears a refused file's notice, which would otherwise stay.
    <form
      action={investigation.start}
      onSubmit={() => upload.refuse?.(undefined)}
    >
      <input type="hidden" name="id" value={requestId} />
      <InvestigateButton again={again} disabled={upload.pending || asking} />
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
