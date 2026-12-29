import { z } from "zod";

import type { StoredDocument } from "@/lib/document-model";
import type { Github } from "@/lib/github";
import { RequestStatus, type WorkRequest } from "@/lib/request-model";

// One shape for each concept. `raw` keeps the source's whole record.
export type Ticket = {
  id: string;
  source: "github" | "workbot";
  title: string;
  body: string;
  state: string;
  assignee: string | null;
  team: string | null;
  labels: string[];
  link: string;
  updatedAt: string;
  raw: unknown;
};

export type Contact = {
  id: string;
  source: "github" | "document";
  name: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  raw: unknown;
};

// GitHub's list gives names, and its webhook gives objects.
const loginSchema = z.union([
  z.string(),
  z.object({ login: z.string() }).transform(({ login }) => login),
]);
const labelSchema = z.union([
  z.string(),
  z.object({ name: z.string() }).transform(({ name }) => name),
]);

export const issueSchema = z.object({
  number: z.number(),
  title: z.string(),
  body: z.string().nullish(),
  state: z.string().toLowerCase(),
  assignees: z.array(loginSchema),
  labels: z.array(labelSchema).default([]),
  updated_at: z.string(),
});

export function fromIssue(
  raw: unknown,
  { owner, repo }: Pick<Github, "owner" | "repo">,
): Ticket {
  const issue = issueSchema.parse(raw);
  return {
    id: `github#${issue.number}`,
    source: "github",
    title: issue.title,
    body: issue.body ?? "",
    state: issue.state,
    assignee: issue.assignees[0] ?? null,
    team: null,
    labels: issue.labels,
    link: `https://github.com/${owner}/${repo}/issues/${issue.number}`,
    updatedAt: issue.updated_at,
    raw,
  };
}

export function fromRequest(request: WorkRequest): Ticket {
  return {
    id: `workbot#${request.id}`,
    source: "workbot",
    title: request.title,
    body: request.details,
    state: request.status === RequestStatus.Done ? "closed" : "open",
    assignee: null,
    team: request.team,
    labels: [],
    link: `/requests/${request.id}`,
    updatedAt: request.updatedAt,
    raw: request,
  };
}

export function fromLogin(raw: unknown): Contact {
  const login = loginSchema.parse(raw);
  return {
    id: `github#${login}`,
    source: "github",
    name: login,
    company: null,
    email: null,
    phone: null,
    raw,
  };
}

const text = z.string().nullish().catch(null);

// The sender's fields in an invoice, an email or a letter. A job posting has none of them.
const senderSchema = z.object({
  vendor: text,
  vendorEmail: text,
  vendorPhone: text,
  sender: text,
  fields: z
    .array(z.object({ name: z.string(), value: z.string() }))
    .nullish()
    .catch(null),
});

// Whole labels only: an "Emergency contact phone" is someone else's.
const EMAIL_LABEL = /^(your |contact )?e-?mail( address)?:?$/i;
const PHONE_LABEL =
  /^(your |contact )?(phone|telephone|mobile|cell)( phone)?( number)?:?$/i;
const COMPANY_LABEL = /^(your )?(company|organi[sz]ation)( name)?:?$/i;

// The address is captured without what wraps it, such as <mailto:…>.
const ADDRESS =
  /[<([]?(?:mailto:)?([^\s<>()[\]"',;:@][^\s<>()[\]",;:@]*@[^\s<>()[\]",;:@]*\w)[>)\]]?/i;
const EDGES = /^[\s"',;:-]+|[\s"',;:-]+$/g;

export function fromDocument({
  id,
  kind,
  record,
}: Pick<StoredDocument, "id" | "kind" | "record">): Contact | undefined {
  const { vendor, vendorEmail, vendorPhone, sender, fields } =
    senderSchema.parse(record);
  const field = (label: RegExp) =>
    fields?.find(({ name }) => label.test(name.trim()))?.value;

  const written = [vendorEmail, sender, field(EMAIL_LABEL)].join(" ");
  const email = written.match(ADDRESS)?.[1].toLowerCase() ?? null;
  const contact = {
    name: sender?.replace(ADDRESS, "").replace(EDGES, "") || null,
    company: vendor || field(COMPANY_LABEL) || null,
    email,
    phone: vendorPhone || field(PHONE_LABEL) || null,
  };
  if (!Object.values(contact).some(Boolean)) return;
  return {
    id: `document#${email ?? id}`,
    source: "document",
    ...contact,
    raw: { kind, ...record },
  };
}
