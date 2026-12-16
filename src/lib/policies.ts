import "server-only";

import { cache } from "react";

import {
  DocumentFileError,
  type KnowledgeDocument,
  listDocuments,
} from "@/lib/knowledge";

export type Policy = KnowledgeDocument & { summary: string };

// The policy pages and /research need the summary, which other sections don't have.
export function toPolicy(document: KnowledgeDocument): Policy {
  const { path, summary } = document;
  if (!summary) {
    throw new DocumentFileError(`${path}.md`, "a policy needs a summary");
  }
  return { ...document, summary };
}

// A view of the knowledge base's `policies` section.
export const listPolicies = cache((): Policy[] =>
  listDocuments(["policies"]).map(toPolicy),
);

export function getPolicy(
  slug: string,
  policies = listPolicies(),
): Policy | undefined {
  return policies.find((policy) => policy.slug === slug);
}
