import { z } from "zod";

// Every field is required: OpenAI's strict mode has no optional fields, so a
// value a document may not state is nullable instead.

const date = (what: string) =>
  z
    .string()
    .nullable()
    .describe(
      `${what}, as YYYY-MM-DD whatever format the document uses, or null when it doesn't state one`,
    );

const amount = (what: string) =>
  z
    .number()
    .nullable()
    .describe(
      `${what}, as a plain number without currency signs or thousands separators`,
    );

const list = (what: string) =>
  z
    .array(z.string())
    .nullable()
    .describe(`${what}, one entry each, or null when it states none`);

const LineItem = z.object({
  description: z.string().describe("What the line charges for"),
  quantity: z.number().nullable().describe("How many, when stated"),
  unitPrice: amount("The price of one"),
  amount: amount("The line's total"),
});

export const Invoice = z
  .object({
    vendor: z
      .string()
      .nullable()
      .describe("The business that issued the invoice and is owed the money"),
    vendorEmail: z.string().nullable().describe("The vendor's email address"),
    vendorPhone: z
      .string()
      .nullable()
      .describe("The vendor's phone number, exactly as written"),
    number: z
      .string()
      .nullable()
      .describe("The invoice or receipt number, exactly as written"),
    issueDate: date("The date the invoice was issued"),
    dueDate: date("The date payment is due"),
    currency: z
      .string()
      .nullable()
      .describe("The ISO 4217 code of the amounts' currency, such as USD"),
    lineItems: z
      .array(LineItem)
      .nullable()
      .describe("Each charged line, in the document's order"),
    subtotal: amount("The total before tax"),
    tax: amount("The tax charged"),
    total: amount("The total to pay, or paid for a receipt"),
    paymentTerms: z
      .string()
      .nullable()
      .describe("How and when to pay, such as Net 30, or that it is paid"),
  })
  .describe("An invoice or a receipt");

export const Email = z
  .object({
    sender: z
      .string()
      .nullable()
      .describe("Who sent it: their name and address as written"),
    recipients: list("Who it is addressed to, including copies"),
    subject: z.string().nullable().describe("The subject line"),
    intent: z
      .enum(["complaint", "request", "question", "information"])
      .describe(
        "complaint: something went wrong or the sender is unhappy with something, even if they also ask for a fix. request: asks the reader to do, approve or send something, and nothing went wrong. question: only asks for information. information: tells the reader something and asks for nothing.",
      ),
    actionItems: list("What the reader is asked to do"),
    urgency: z
      .enum(["low", "medium", "high"])
      .describe(
        "high: something is overdue, broken or must be handled today. medium: it has a deadline within the next two weeks. low: it has no deadline, or one further away.",
      ),
  })
  .describe("An email");

export const Letter = z
  .object({
    sender: z
      .string()
      .nullable()
      .describe("Who wrote or filled it in: a person or an organization"),
    recipient: z
      .string()
      .nullable()
      .describe("Who it is addressed or submitted to"),
    date: date("The date it was written or filled in"),
    subject: z
      .string()
      .nullable()
      .describe("Its subject line or the form's title"),
    summary: z.string().describe("What it says, in one or two sentences"),
    fields: z
      .array(
        z.object({
          name: z.string().describe("The field's label"),
          value: z.string().describe("What was entered in it"),
        }),
      )
      .nullable()
      .describe(
        "Each filled field of a form, or null for a letter without fields",
      ),
    requests: list("What it asks the reader to do"),
  })
  .describe("A letter, or a filled form");

export const Job = z
  .object({
    title: z.string().nullable().describe("The job's title"),
    company: z.string().nullable().describe("The company that is hiring"),
    location: z
      .string()
      .nullable()
      .describe("Where the job is: a city, a region or a country"),
    salary: z
      .object({
        min: amount("The lowest pay offered"),
        max: amount("The highest pay offered"),
        currency: z
          .string()
          .nullable()
          .describe("The ISO 4217 code of the pay's currency, such as USD"),
        period: z
          .enum(["hour", "month", "year"])
          .nullable()
          .describe("What the pay is for: an hour, a month or a year of work"),
      })
      .nullable()
      .describe("The pay range, or null when the posting doesn't state pay"),
    requirements: list("What a candidate must have or know"),
    responsibilities: list("What the person in the job will do"),
    workplace: z
      .enum(["remote", "hybrid", "onsite"])
      .nullable()
      .describe(
        "remote: the work can be done entirely from elsewhere. hybrid: some days at the workplace and some elsewhere. onsite: every day at the workplace. Null when the posting doesn't say.",
      ),
  })
  .describe("A job posting");

export const schemas = {
  invoice: Invoice,
  email: Email,
  letter: Letter,
  job: Job,
} as const;

export type DocumentKind = keyof typeof schemas;

export const KINDS = Object.keys(schemas) as DocumentKind[];

export function isDocumentKind(kind: unknown): kind is DocumentKind {
  return typeof kind === "string" && Object.hasOwn(schemas, kind);
}

// A document as stored with the request it was filed as.
export const storedDocumentSchema = z.object({
  id: z.uuid(),
  requestId: z.uuid(),
  name: z.string(),
  kind: z.enum(KINDS),
  record: z.record(z.string(), z.unknown()),
  confidence: z.record(z.string(), z.number()),
  review: z.array(z.string()),
  createdAt: z.iso.datetime(),
});

export type StoredDocument = z.infer<typeof storedDocumentSchema>;
