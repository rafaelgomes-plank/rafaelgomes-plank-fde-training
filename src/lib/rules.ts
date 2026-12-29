import { z } from "zod";

import file from "@/../content/rules.json";
import { customer } from "@/lib/customer";
import type { DocumentKind } from "@/lib/document-model";

const id = z.string().min(1);

const ruleSchema = z.discriminatedUnion("do", [
  z.strictObject({
    id,
    on: z.literal("contact"),
    do: z.literal("normalizePhone"),
  }),
  z.strictObject({
    id,
    on: z.literal("contact"),
    do: z.literal("companyFromEmail"),
    except: z.array(z.string()),
  }),
  z.strictObject({
    id,
    on: z.literal("ticket"),
    do: z.literal("setTeam"),
    words: z.array(z.string().regex(/^[a-z]+$/)),
    team: z.enum(customer.teams.map((team) => team.id)),
  }),
  z.strictObject({
    id,
    on: z.literal("invoice"),
    do: z.literal("checkTotal"),
    over: z.number(),
    currency: z.string(),
  }),
]);

type Rule = z.infer<typeof ruleSchema>;

export const rulesSchema = z
  .array(ruleSchema)
  .refine(
    (rules) => new Set(rules.map((rule) => rule.id)).size === rules.length,
    "Two rules have the same id.",
  );

const rules = rulesSchema.parse(file);

export type Change = {
  rule: string;
  field: string;
  from: unknown;
  to: unknown;
};

// A number with a country code, or a North American one, in E.164. Any other stays as written.
export function normalizePhone(phone: string): string {
  if (!/^[\d\s()+./-]+$/.test(phone)) return phone;
  if (/^[\s(]*\+/.test(phone)) {
    // Britain writes a zero that is dialed only without the country code.
    const digits = phone.replace("(0)", "").replace(/\D/g, "");
    return /^\d{7,15}$/.test(digits) ? `+${digits}` : phone;
  }
  const digits = phone.replace(/\D/g, "");
  if (/^1?\d{10}$/.test(digits)) return `+1${digits.slice(-10)}`;
  return phone;
}

// Each phone number in a question, in the form that a search compares. Without
// +1, since a number stored as written, such as one with an extension, has none.
export const normalizePhones = (text: string) =>
  text.replace(/[(+\d][\d\s()+./-]{5,}\d/g, (phone) => {
    const digits = normalizePhone(phone).replace(/[^\d+]/g, "");
    // The space keeps an extension such as x5 a word of its own.
    return `${digits.replace(/^\+1(?=\d{10}$)/, "")} `;
  });

// The name before the ending, such as "north-wind" in sales@mail.north-wind.co.uk.
const DOMAIN_NAME =
  /([^.@]+)(\.(co|com|org|net|gov|gob|ac|edu|or|ne))?\.[^.]+$/;

function companyFrom(email: string, except: string[]): string | null {
  const name = email.match(DOMAIN_NAME)?.[1];
  if (!name || except.includes(name)) return null;
  return name
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

type Records = {
  contact: {
    company: string | null;
    email: string | null;
    phone: string | null;
  };
  ticket: { title: string; team: string | null };
  invoice: { total: number | null; currency: string | null; review: string[] };
};

function run(rule: Rule, record: Records[Rule["on"]]) {
  if (rule.do === "normalizePhone") {
    const { phone } = record as Records["contact"];
    return { phone: phone && normalizePhone(phone) };
  }
  if (rule.do === "companyFromEmail") {
    const { company, email } = record as Records["contact"];
    return {
      company: company ?? (email && companyFrom(email, rule.except)),
    };
  }
  if (rule.do === "setTeam") {
    const { title, team } = record as Records["ticket"];
    const words = new RegExp(`\\b(${rule.words.join("|")})\\b`, "i");
    return { team: team ?? (words.test(title) ? rule.team : null) };
  }
  const { total, currency, review } = record as Records["invoice"];
  const isLarge = currency === rule.currency && (total ?? 0) > rule.over;
  return {
    review: isLarge ? [...new Set([...review, "total"])] : review,
  };
}

// In the file's order, so each rule sees what the ones before it changed.
export function applyRules<
  On extends keyof Records,
  T extends Records[On] & { changes?: Change[] },
>(on: On, original: T): T & { changes: Change[] } {
  let record = original;
  const changes = [...(original.changes ?? [])];
  for (const rule of rules.filter((rule) => rule.on === on)) {
    const [[field, to]] = Object.entries(run(rule, record));
    const from = record[field as keyof T];
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    changes.push({ rule: rule.id, field, from, to });
    record = { ...record, [field]: to };
  }
  return { ...record, changes };
}

// A document's fields to check, once the invoice rules have run.
export function checkDocument(
  kind: DocumentKind,
  record: unknown,
  review: string[],
): { review: string[]; changes: Change[] } {
  if (kind !== "invoice") return { review, changes: [] };
  const { total, currency } = record as Records["invoice"];
  const checked = applyRules("invoice", { total, currency, review });
  return { review: checked.review, changes: checked.changes };
}
