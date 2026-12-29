import "server-only";

import { NoOutputGeneratedError } from "ai";
import { NonRetriableError } from "inngest";
import { z } from "zod";

import { inngest } from "@/inngest/client";
import { documentReceived, documentReviewed } from "@/inngest/events";
import { classify } from "@/lib/classify";
import { documentModel, NoDocumentModelError } from "@/lib/document-intake";
import { fieldLabel } from "@/lib/document-format";
import { type DocumentKind, schemas } from "@/lib/document-model";
import { readDocumentSchema, team, toRequest } from "@/lib/document-request";
import { attachDocument } from "@/lib/documents";
import { extract, type Resolved } from "@/lib/extract";
import {
  failItem,
  fileOf,
  fileRequest,
  getItem,
  InboxInputError,
  InboxItemMissingError,
  updateItem,
} from "@/lib/inbox";
import { notify } from "@/lib/notify";
import {
  RequestStoreFullError,
  RequestValidationError,
} from "@/lib/request-errors";
import { type Change, checkDocument } from "@/lib/rules";
import { withTrace } from "@/lib/tracing";

// Until sign-in exists, the uploader has no name.
export const UPLOADER = "uploader";
export const INBOX_LINK = "/admin/inbox";
export const REVIEW_TIMEOUT = "3d";

const NOUNS = {
  invoice: "invoice",
  email: "email",
  letter: "letter",
  job: "job posting",
} as const satisfies Record<DocumentKind, string>;

function aNoun(kind: DocumentKind): string {
  const noun = NOUNS[kind];
  return `${/^[aeiou]/.test(noun) ? "An" : "A"} ${noun}`;
}

export function reviewMessage(kind: DocumentKind, review: string[]): string {
  return `${aNoun(kind)} in the inbox needs a review: check ${review.map(fieldLabel).join(", ")}.`;
}

export function waitedMessage(kind: DocumentKind): string {
  return `${aNoun(kind)} has waited over a day for a review.`;
}

export function filedMessage(kind: DocumentKind, title: string): string {
  return `Your ${NOUNS[kind]} was filed as "${title}".`;
}

export function rejectedMessage(kind: DocumentKind): string {
  return `Your ${NOUNS[kind]} was not filed: a reviewer rejected it.`;
}

export function expiredMessage(kind: DocumentKind): string {
  return `Your ${NOUNS[kind]} was not filed: no one reviewed it within 3 days.`;
}

type Extraction = {
  record: Record<string, unknown>;
  confidence: Record<string, number>;
  review: string[];
  // Missing from an extraction saved before the rules existed.
  changes?: Change[];
  cut: boolean;
};

type Filed = { id: string; title: string; team: string };

// Retrying can't fix these, so they end the run at once.
const FINAL_ERRORS = [
  InboxItemMissingError,
  InboxInputError,
  RequestStoreFullError,
  RequestValidationError,
  NoDocumentModelError,
  NoOutputGeneratedError,
  z.ZodError,
];

async function final<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!FINAL_ERRORS.some((type) => error instanceof type)) throw error;
    throw new NonRetriableError((error as Error).message, { cause: error });
  }
}

// Read from the database in each step, so a replay finds the same bytes.
async function source(id: string): Promise<Resolved> {
  const file = await fileOf(id);
  if (!file) throw new InboxItemMissingError(id);
  return {
    type: "file",
    data: file.data,
    mediaType: file.mediaType,
    origin: file.name,
  };
}

async function classifyItem(id: string): Promise<DocumentKind> {
  const kind = await withTrace(
    { tenant: "workflow", name: "document.classify" },
    async () => classify(await source(id), documentModel()),
  );
  await updateItem(id, { kind });
  return kind;
}

async function extractItem(id: string, kind: DocumentKind) {
  const { data, confidence, cut, ...extracted } = await withTrace(
    { tenant: "workflow", name: "document.extract" },
    async () => extract(await source(id), schemas[kind], documentModel()),
  );
  const record = data as Record<string, unknown>;
  const { review, changes } = checkDocument(kind, record, extracted.review);
  await updateItem(id, { status: "extracted", record, confidence, review });
  return { record, confidence, review, changes, cut } satisfies Extraction;
}

async function askForReview(
  id: string,
  kind: DocumentKind,
  extraction: Extraction,
) {
  const { record, review, cut } = extraction;
  const document = readDocumentSchema.parse({ kind, record, review, cut });
  await updateItem(id, { status: "awaiting_review" });
  return team(document);
}

async function close(
  id: string,
  kind: DocumentKind,
  status: "rejected" | "expired",
) {
  await updateItem(id, { status });
  const message =
    status === "rejected" ? rejectedMessage(kind) : expiredMessage(kind);
  await notify(UPLOADER, message, INBOX_LINK);
}

// Corrections may name any field of the kind's schema, and must still fit it.
async function fileItem(
  id: string,
  kind: DocumentKind,
  extraction: Extraction,
  corrections: Record<string, unknown>,
  checked: boolean,
) {
  const document = readDocumentSchema.parse({
    kind,
    record: { ...extraction.record, ...corrections },
    review: extraction.review,
    cut: extraction.cut,
    checked,
  });
  const record: Record<string, unknown> = document.record;
  const request = await fileRequest(id, toRequest(document));
  const filed: Filed = {
    id: request.id,
    title: request.title,
    team: request.team,
  };
  return { request: filed, record };
}

async function attachItem(
  id: string,
  kind: DocumentKind,
  extraction: Extraction,
  requestId: string,
  record: Record<string, unknown>,
) {
  const item = await getItem(id);
  if (!item) throw new InboxItemMissingError(id);
  const { confidence, review, changes } = extraction;
  await attachDocument(requestId, {
    name: item.name,
    kind,
    record,
    confidence,
    review,
    changes,
  });
  await updateItem(id, { status: "stored", record });
}

export const documentApproval = inngest.createFunction(
  {
    id: "document-approval",
    retries: 3,
    triggers: [documentReceived],
    onFailure: ({ event, error }) =>
      failItem(event.data.event.data.id, error.message),
  },
  async ({ event, step, group }) => {
    const { id } = event.data;
    const kind = await step.run("classify", () =>
      final(() => classifyItem(id)),
    );
    const extraction = await step.run("extract", () =>
      final(() => extractItem(id, kind)),
    );

    const file = async (
      corrections: Record<string, unknown>,
      checked: boolean,
    ) => {
      const { request, record } = await step.run("file", () =>
        final(() => fileItem(id, kind, extraction, corrections, checked)),
      );
      await step.run("attach", () =>
        final(() => attachItem(id, kind, extraction, request.id, record)),
      );
      await step.run("notify", () =>
        notify(
          UPLOADER,
          filedMessage(kind, request.title),
          `/requests/${request.id}`,
        ),
      );
      return request;
    };

    if (extraction.review.length === 0) return file({}, false);
    // Planned together, so the wait is registered before the team can answer.
    // Race mode tells the team at once, not after the wait ends.
    const [, answer] = await group.parallel(() =>
      Promise.all([
        step
          .run("ask-for-review", () =>
            final(() => askForReview(id, kind, extraction)),
          )
          .then((recipient) => {
            // A run saved before this step existed replays null: its team was told.
            if (recipient === null) return;
            return step.run("notify-team", () =>
              notify(
                recipient,
                reviewMessage(kind, extraction.review),
                INBOX_LINK,
              ),
            );
          }),
        step.waitForEvent("review", {
          event: documentReviewed,
          match: "data.id",
          timeout: REVIEW_TIMEOUT,
        }),
      ]),
    );
    if (answer === null) {
      return step.run("expire", () => final(() => close(id, kind, "expired")));
    }
    if (answer.data.decision === "rejected") {
      return step.run("reject", () => final(() => close(id, kind, "rejected")));
    }
    return file(answer.data.fields ?? {}, true);
  },
);
