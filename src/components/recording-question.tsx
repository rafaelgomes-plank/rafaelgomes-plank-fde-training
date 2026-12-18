"use client";

import { useActionState, useEffect } from "react";

import { useBusy, usePageActions } from "@/components/investigation-scope";
import { Notice } from "@/components/notice";
import { PendingButton } from "@/components/pending-button";
import { Input } from "@/components/ui/input";
import type { QuestionState } from "@/lib/recording-attachment";
import { MAX_QUESTION } from "@/lib/recording-limits";

type RecordingQuestionProps = {
  // askAboutRecording, bound to the recording.
  ask: (state: QuestionState, formData: FormData) => Promise<QuestionState>;
  inputId: string;
};

function Reply({ state }: { state: QuestionState }) {
  if (state.problem) {
    return <Notice variant="destructive">{state.problem}</Notice>;
  }
  if (!state.answer) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-muted-foreground wrap-anywhere">
        {state.question}
      </p>
      <p className="leading-7 wrap-anywhere">{state.answer}</p>
    </div>
  );
}

export function RecordingQuestion({ ask, inputId }: RecordingQuestionProps) {
  const [state, action, pending] = useActionState(ask, {});
  const busy = useBusy();
  const { setAsking } = usePageActions();

  // Next.js runs a tab's actions one at a time, so the page's other actions wait for this one.
  useEffect(() => {
    if (!pending) return;
    setAsking?.(true);
    return () => setAsking?.(false);
  }, [pending, setAsking]);
  return (
    <form action={action} className="flex flex-col gap-3">
      <fieldset disabled={busy} className="contents">
        <label htmlFor={inputId} className="text-sm font-medium">
          Ask about this recording
        </label>
        <div className="flex gap-2">
          <Input
            id={inputId}
            name="question"
            required
            maxLength={MAX_QUESTION}
            autoComplete="off"
          />
          <PendingButton type="submit" variant="outline" busyLabel="Asking…">
            Ask
          </PendingButton>
        </div>
      </fieldset>
      <div aria-live="polite" className="empty:hidden">
        {!pending && <Reply state={state} />}
      </div>
    </form>
  );
}
