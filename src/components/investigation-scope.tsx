"use client";

import { createContext, use, useActionState } from "react";

import { investigateRequest } from "@/app/requests/[id]/actions";
import { InvestigateButton } from "@/components/investigate-button";
import { Notice } from "@/components/notice";

type Investigation = {
  problem?: string;
  pending: boolean;
  start?: (formData: FormData) => void;
};

const InvestigationContext = createContext<Investigation>({ pending: false });

// Shares one page's investigation between its Research section and its other actions.
export function InvestigationScope({
  children,
}: {
  children: React.ReactNode;
}) {
  const [{ problem }, start, pending] = useActionState(investigateRequest, {});
  return (
    <InvestigationContext value={{ problem, pending, start }}>
      {children}
    </InvestigationContext>
  );
}

// Next.js runs a tab's actions one at a time, so a press here would wait for the run to end.
export function DisabledWhileInvestigating({
  children,
}: {
  children: React.ReactNode;
}) {
  const { pending } = use(InvestigationContext);
  return (
    <fieldset disabled={pending} className="contents">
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
  const { start } = use(InvestigationContext);
  return (
    <form action={start}>
      <input type="hidden" name="id" value={requestId} />
      <InvestigateButton again={again} />
    </form>
  );
}

export function InvestigationProblem() {
  const { problem, pending } = use(InvestigationContext);
  if (!problem || pending) return null;
  return (
    <Notice variant="destructive" title="No new report">
      {problem}
    </Notice>
  );
}
