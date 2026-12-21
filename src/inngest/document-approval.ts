import "server-only";

import { NonRetriableError } from "inngest";
import { z } from "zod";

import { inngest } from "@/inngest/client";
import { documentReceived, documentReviewed } from "@/inngest/events";
import { classify } from "@/lib/classify";
import { documentModel, NoDocumentModelError } from "@/lib/document-intake";
import { fieldLabel } from "@/lib/document-format";
import { type DocumentKind, schemas } from "@/lib/document-model";
import { type ReadDocument, toRequest } from "@/lib/document-request";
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

export function reviewMessage(kind: DocumentKind, review: string[]): string {
  const noun = NOUNS[kind];
  const article = /^[aeiou]/.test(noun) ? "An" : "A";
  return `${article} ${noun} in the inbox needs a review: check ${review.map(fieldLabel).join(", ")}.`;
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

function readDocument(
  kind: DocumentKind,
  extraction: Extraction,
  record: Record<string, unknown>,
  checked: boolean,
): ReadDocument {
  const { review, cut } = extraction;
  return { kind, record, review, cut, checked } as ReadDocument;
}

async function classifyItem(id: string): Promise<DocumentKind> {
  const kind = await classify(await source(id), documentModel());
  await updateItem(id, { kind });
  return kind;
}

async function extractItem(id: string, kind: DocumentKind) {
  const { data, confidence, review, cut } = await extract(
    await source(id),
    schemas[kind],
    documentModel(),
  );
  const record = data as Record<string, unknown>;
  await updateItem(id, { status: "extracted", record, confidence, review });
  return { record, confidence, review, cut } satisfies Extraction;
}

async function askForReview(
  id: string,
  kind: DocumentKind,
  extraction: Extraction,
) {
  const { team } = toRequest(
    readDocument(kind, extraction, extraction.record, false),
  );
  await updateItem(id, { status: "awaiting_review" });
  await notify(team, reviewMessage(kind, extraction.review), INBOX_LINK);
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
  const record = schemas[kind]
    .strict()
    .parse({ ...extraction.record, ...corrections }) as Record<string, unknown>;
  const request = await fileRequest(
    id,
    toRequest(readDocument(kind, extraction, record, checked)),
  );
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
  const { confidence, review } = extraction;
  await attachDocument(requestId, {
    name: item.name,
    kind,
    record,
    confidence,
    review,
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
  async ({ event, step }) => {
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
    const [, answer] = await Promise.all([
      step.run("ask-for-review", () =>
        final(() => askForReview(id, kind, extraction)),
      ),
      step.waitForEvent("review", {
        event: documentReviewed,
        match: "data.id",
        timeout: REVIEW_TIMEOUT,
      }),
    ]);
    if (answer === null) {
      return step.run("expire", () => final(() => close(id, kind, "expired")));
    }
    if (answer.data.decision === "rejected") {
      return step.run("reject", () => final(() => close(id, kind, "rejected")));
    }
    return file(answer.data.fields ?? {}, true);
  },
);
