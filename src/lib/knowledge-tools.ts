import "server-only";

import { z } from "zod";

import {
  getPolicy,
  listPolicies,
  type Policy,
  searchPolicies,
} from "@/lib/policies";
import { type Tool, tool } from "@/lib/tools";

let loaded: Policy[] | undefined;

// Read once per process: `listPolicies` only caches within a web request.
function policies(): Policy[] {
  return (loaded ??= listPolicies());
}

export const searchKnowledgeBase = tool({
  name: "search_knowledge_base",
  description:
    "Searches the company's policies for the question's words and returns each matching policy's slug, title and matching lines, best match first. Call it first for any question. If nothing matches, try other words.",
  input: z.object({
    question: z.string().trim().min(1).max(400),
  }),
  run: async ({ question }, context) => {
    const matches = searchPolicies(question, policies());
    if (matches.length === 0) {
      return { ok: true, output: "No policy mentions these words." };
    }
    const sections = matches.map(({ policy: { slug, title }, lines }) => {
      context?.sawPolicy?.({ slug, title });
      return [`${slug}: ${title}`, ...lines].join("\n");
    });
    return { ok: true, output: sections.join("\n\n") };
  },
});

export const readPolicy = tool({
  name: "read_policy",
  description:
    "Returns a policy's full text. Call it before you rely on a policy, because the search shows only the matching lines.",
  input: z.object({
    slug: z.string().trim().min(1).describe("For example: refunds"),
  }),
  run: async ({ slug }, context) => {
    const policy = getPolicy(slug, policies());
    if (!policy) throw new Error(`there is no policy "${slug}"`);
    context?.sawPolicy?.({ slug, title: policy.title });
    return { ok: true, output: `# ${policy.title}\n\n${policy.body}` };
  },
});

export const KNOWLEDGE_TOOLS: Tool[] = [searchKnowledgeBase, readPolicy];
