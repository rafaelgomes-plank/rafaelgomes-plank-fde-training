import type { Metadata } from "next";

import { submitNewRequest } from "@/app/requests/new/actions";
import { initialNewRequestFormState } from "@/app/requests/new/form-state";
import { NewRequestForm } from "@/components/new-request-form";
import {
  REQUEST_PRIORITIES,
  REQUEST_TEAMS,
  RequestPriority,
} from "@/lib/request-schema";

export const metadata: Metadata = {
  title: "New request",
};

export default function NewRequestPage() {
  return (
    <main className="mx-auto flex w-full max-w-264 flex-1 flex-col gap-9 px-6 pt-12 pb-14 sm:px-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">New request</h1>
        <p className="text-muted-foreground">
          Tell us what you need and we&apos;ll get it to the right team.
        </p>
      </div>
      <NewRequestForm
        action={submitNewRequest}
        initialState={initialNewRequestFormState({
          // Shown up front so the user sees the default before submitting.
          priority: RequestPriority.Normal,
        })}
        teams={REQUEST_TEAMS}
        priorities={REQUEST_PRIORITIES}
      />
    </main>
  );
}
