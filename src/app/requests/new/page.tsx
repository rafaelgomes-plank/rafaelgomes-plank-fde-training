import type { Metadata } from "next";
import { Suspense } from "react";

import { submitDocument, submitNewRequest } from "@/app/requests/new/actions";
import { initialNewRequestFormState } from "@/app/requests/new/form-state";
import { DocumentUpload } from "@/components/document-upload";
import { NewRequestForm } from "@/components/new-request-form";
import { Track } from "@/lib/analytics";
import { customer } from "@/lib/customer";
import {
  REQUEST_PRIORITIES,
  REQUEST_TEAMS,
  RequestPriority,
} from "@/lib/request-model";

export const metadata: Metadata = {
  title: "New request",
};

// Seconds filing from a document may take, for its 2 model calls.
export const maxDuration = 120;

export default function NewRequestPage() {
  return (
    <main className="mx-auto flex w-full max-w-264 flex-1 flex-col gap-9 px-6 pt-12 pb-14 sm:px-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">New request</h1>
        <p className="text-muted-foreground">
          Tell us what you need and we&apos;ll get it to the right team.
        </p>
      </div>
      <section
        aria-label="File it from a document"
        className="flex flex-col gap-3"
      >
        <p className="text-muted-foreground">
          Have it in a PDF or an image? WorkBot can read it and fill in the
          request for you.
        </p>
        <DocumentUpload action={submitDocument} />
      </section>
      <NewRequestForm
        action={submitNewRequest}
        initialState={initialNewRequestFormState({
          priority: RequestPriority.Normal,
        })}
        teams={REQUEST_TEAMS}
        defaultTeam={customer.defaultTeam}
        priorities={REQUEST_PRIORITIES}
      />
      <Suspense fallback={null}>
        <Track event="request_form_viewed" properties={{}} />
      </Suspense>
    </main>
  );
}
