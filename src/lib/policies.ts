import "server-only";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import matter from "gray-matter";
import { cache } from "react";
import { z } from "zod";

const POLICY_FILE = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

// YAML parses an unquoted date as a Date, a quoted one as a string.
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

// gray-matter evals `---js` front matter.
function refuseJavaScript(): never {
  throw new Error("JavaScript front matter is not allowed");
}

const FRONT_MATTER_ENGINES = {
  js: refuseJavaScript,
  javascript: refuseJavaScript,
};

export function parsePolicy(fileName: string, source: string): Policy {
  const slug = POLICY_FILE.exec(fileName)?.[1];
  if (!slug) {
    throw new PolicyFileError(
      fileName,
      "the name must be a lowercase, hyphenated slug ending in .md",
    );
  }

  let parsed: matter.GrayMatterFile<string>;
  try {
    parsed = matter(source, { engines: FRONT_MATTER_ENGINES });
  } catch (error) {
    throw new PolicyFileError(
      fileName,
      error instanceof Error ? error.message : String(error),
    );
  }
  const { data, content } = parsed;
  const result = policyFrontMatterSchema.safeParse(data);
  if (!result.success) {
    throw new PolicyFileError(fileName, z.prettifyError(result.error));
  }

  return { ...result.data, slug, body: content.trim() };
}

export type PolicyFile = { fileName: string; source: string };

// Notes for agents, not policies.
const IGNORED_FILES = new Set(["CLAUDE.md", "AGENTS.md"]);

// Throws on an invalid file, so a broken policy fails the build.
export function parsePolicies(files: PolicyFile[]): Policy[] {
  return files
    .filter(
      ({ fileName }) => /\.md$/i.test(fileName) && !IGNORED_FILES.has(fileName),
    )
    .map(({ fileName, source }) => parsePolicy(fileName, source))
    .sort((a, b) => a.title.localeCompare(b.title, "en"));
}

// Literal paths, so the build traces only this folder.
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

export const listPolicies = cache((): Policy[] =>
  parsePolicies(readPolicyFiles()),
);

// Matched in memory, so a slug never becomes a file path.
export function getPolicy(slug: string): Policy | undefined {
  return listPolicies().find((policy) => policy.slug === slug);
}
