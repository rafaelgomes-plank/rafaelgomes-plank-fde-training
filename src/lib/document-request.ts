import { z } from "zod";

import { customer } from "@/lib/customer";
import {
  clip,
  fieldLabel,
  formatValue,
  NOT_STATED,
} from "@/lib/document-format";
import {
  type DocumentKind,
  Email,
  Invoice,
  Job,
  Letter,
  type schemas,
} from "@/lib/document-model";
import { MAX_TEXT_CHARS } from "@/lib/extract";
import { storable } from "@/lib/reports";
import {
  type NewWorkRequest,
  RequestPriority,
  type RequestTeam,
} from "@/lib/request-model";

export const MAX_TITLE = 120;
export const MAX_DETAILS = 5000;

export const CUT_NOTE = `The document was cut at ${MAX_TEXT_CHARS.toLocaleString("en-US")} characters, so fields past that point may be missing.`;

type Records = { [K in DocumentKind]: z.output<(typeof schemas)[K]> };

export type ReadDocument = {
  [K in DocumentKind]: {
    kind: K;
    record: Records[K];
    review: string[];
    cut: boolean;
    // A reviewer approved the fields in `review`.
    checked?: boolean;
  };
}[DocumentKind];

const reading = {
  review: z.array(z.string()),
  cut: z.boolean(),
  checked: z.boolean().optional(),
};

const { vendorEmail, vendorPhone } = Invoice.shape;

// An invoice extracted before these fields existed can still be filed.
const FiledInvoice = Invoice.extend({
  vendorEmail: vendorEmail.default(null),
  vendorPhone: vendorPhone.default(null),
});

// Checks a record against its kind's schema, refusing fields the schema doesn't name.
export const readDocumentSchema: z.ZodType<ReadDocument> = z.discriminatedUnion(
  "kind",
  [
    z.object({
      kind: z.literal("invoice"),
      record: FiledInvoice.strict(),
      ...reading,
    }),
    z.object({ kind: z.literal("email"), record: Email.strict(), ...reading }),
    z.object({
      kind: z.literal("letter"),
      record: Letter.strict(),
      ...reading,
    }),
    z.object({ kind: z.literal("job"), record: Job.strict(), ...reading }),
  ],
);

type Shape = {
  title: (string | false)[];
  summary: string;
  // Shown in the summary, so left out of the other fields.
  summarized: string[];
};

function bullets(heading: string, items: string[] | null): string {
  if (!items?.length) return `${heading}: none stated.`;
  return [`${heading}:`, ...items.map((item) => `- ${item}`)].join("\n");
}

function either(value: string | number | null): string {
  return value === null ? NOT_STATED.toLowerCase() : String(value);
}

function invoice(record: Records["invoice"]): Shape {
  const { vendor, number, total, currency, dueDate } = record;
  const amount = total === null ? either(null) : `${total} ${currency ?? ""}`;
  return {
    title: [
      number !== null && vendor !== null && `Invoice ${number} from ${vendor}`,
      vendor !== null && `Invoice from ${vendor}`,
      number !== null && `Invoice ${number}`,
    ],
    summary: `Total: ${amount.trim()}. Due: ${either(dueDate)}.`,
    summarized: ["total", "dueDate"],
  };
}

function email(record: Records["email"]): Shape {
  return {
    title: [
      record.subject ?? false,
      record.sender !== null && `Email from ${record.sender}`,
    ],
    summary: bullets("Action items", record.actionItems),
    summarized: ["actionItems"],
  };
}

function letter(record: Records["letter"]): Shape {
  const requests = record.requests?.length
    ? `\n\n${bullets("It requests", record.requests)}`
    : "";
  return {
    title: [
      record.subject ?? false,
      record.sender !== null && `Letter from ${record.sender}`,
    ],
    summary: `${record.summary}${requests}`,
    summarized: ["summary", "requests"],
  };
}

function job(record: Records["job"]): Shape {
  const { title, company, location, workplace } = record;
  return {
    title: [
      title !== null &&
        company !== null &&
        `Job posting: ${title} at ${company}`,
      title !== null && `Job posting: ${title}`,
      company !== null && `Job posting at ${company}`,
    ],
    summary: `Location: ${either(location)}. Workplace: ${either(workplace)}.`,
    summarized: ["location", "workplace"],
  };
}

const FALLBACK_TITLES = {
  invoice: "Invoice",
  email: "Email",
  letter: "Letter",
  job: "Job posting",
} as const satisfies Record<DocumentKind, string>;

function shape(document: ReadDocument): Shape {
  if (document.kind === "invoice") return invoice(document.record);
  if (document.kind === "email") return email(document.record);
  if (document.kind === "letter") return letter(document.record);
  return job(document.record);
}

export function team(document: ReadDocument): RequestTeam {
  const { filing } = customer;
  if (document.kind !== "email") return filing[document.kind];
  return filing.email[document.record.intent];
}

const URGENCY = {
  low: RequestPriority.Low,
  medium: RequestPriority.Normal,
  high: RequestPriority.High,
} as const;

function priority(document: ReadDocument): RequestPriority {
  if (document.kind !== "email") return RequestPriority.Normal;
  return URGENCY[document.record.urgency];
}

// The first candidate long enough for a title, on one line.
function title(candidates: (string | false)[], fallback: string): string {
  const usable = candidates
    .filter((candidate) => candidate !== false)
    .map((candidate) => storable(candidate).replace(/\s+/g, " ").trim())
    .find((candidate) => candidate.length >= 3);
  return clip(usable ?? fallback, MAX_TITLE);
}

function details(document: ReadDocument, { summary, summarized }: Shape) {
  const fields = Object.entries(document.record)
    .filter(([field]) => !summarized.includes(field))
    .map(([field, value]) => `${fieldLabel(field)}: ${formatValue(value)}`);
  const sections = [summary.trim(), fields.join("\n")];
  // Never clipped: room is kept for these after the body.
  const endings: string[] = [];
  if (document.review.length > 0) {
    const heading = document.checked
      ? "Checked by a reviewer"
      : "Fields to check";
    endings.push(`${heading}: ${document.review.map(fieldLabel).join(", ")}`);
  }
  if (document.cut) endings.push(CUT_NOTE);
  // Postgres refuses a NUL character in text.
  const body = storable(sections.filter(Boolean).join("\n\n"));
  const tail = storable(endings.map((ending) => `\n\n${ending}`).join(""));
  return `${clip(body, MAX_DETAILS - tail.length)}${tail}`;
}

export function toRequest(document: ReadDocument): NewWorkRequest {
  const parts = shape(document);
  return {
    title: title(parts.title, FALLBACK_TITLES[document.kind]),
    details: details(document, parts),
    team: team(document),
    priority: priority(document),
  };
}
