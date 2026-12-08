import "server-only";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import matter from "gray-matter";
import { cache } from "react";
import { z } from "zod";

const POLICY_FILE = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

// YAML reads an unquoted 2026-11-03 as a Date and a quoted one as a string;
// either way the policy keeps it as YYYY-MM-DD.
const updatedSchema = z
  .union([z.date(), z.iso.date()])
  .transform((value) =>
    typeof value === "string" ? value : value.toISOString().slice(0, 10),
  );

export const policyFrontMatterSchema = z.object({
  title: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  updated: updatedSchema,
});

export type Policy = z.infer<typeof policyFrontMatterSchema> & {
  slug: string;
  body: string;
};

export class PolicyFileError extends Error {
  constructor(fileName: string, reason: string) {
    super(`Invalid policy file ${fileName}: ${reason}`);
    this.name = "PolicyFileError";
  }
}

export function parsePolicy(fileName: string, source: string): Policy {
  const slug = POLICY_FILE.exec(fileName)?.[1];
  if (!slug) {
    throw new PolicyFileError(
      fileName,
      "the name must be a lowercase, hyphenated slug ending in .md",
    );
  }

  const { data, content } = matter(source);
  const result = policyFrontMatterSchema.safeParse(data);
  if (!result.success) {
    throw new PolicyFileError(fileName, z.prettifyError(result.error));
  }

  return { ...result.data, slug, body: content.trim() };
}

export type PolicyFile = { fileName: string; source: string };

// Throws on the first invalid file, so a broken policy fails the build.
export function parsePolicies(files: PolicyFile[]): Policy[] {
  return files
    .filter(({ fileName }) => fileName.endsWith(".md"))
    .map(({ fileName, source }) => parsePolicy(fileName, source))
    .sort((a, b) => a.title.localeCompare(b.title, "en"));
}

// The files only change with a deploy, so pages that read them are
// prerendered. The paths stay literal so the build traces only this folder.
function readPolicyFiles(): PolicyFile[] {
  return readdirSync(join(process.cwd(), "src", "content", "policies")).map(
    (fileName) => ({
      fileName,
      source: readFileSync(
        join(process.cwd(), "src", "content", "policies", fileName),
        "utf8",
      ),
    }),
  );
}

// Sorted by title. Read once per render, so edits show up in `next dev`.
export const listPolicies = cache((): Policy[] =>
  parsePolicies(readPolicyFiles()),
);

// Looked up among the files read, so a slug never becomes a file path.
export function getPolicy(slug: string): Policy | undefined {
  return listPolicies().find((policy) => policy.slug === slug);
}
