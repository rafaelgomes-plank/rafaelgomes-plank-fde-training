import "server-only";

import { z } from "zod";

import { getEmbedder } from "@/lib/embeddings";
import {
  type Chunk,
  chunksOf,
  find,
  getDocument,
  grep,
  type KnowledgeDocument,
  listDocuments,
  type Section,
  SECTIONS,
} from "@/lib/knowledge";
import { type Tool, tool, type ToolContext } from "@/lib/tool";

// What a customer may read, as in the public web chat.
export const customerSections: readonly Section[] = ["faq", "policies"];

export const FIND_TOOL = "find";

export const MAX_GREP_LINES = 50;
const MAX_LINE_CHARS = 300;

let loaded: KnowledgeDocument[] | undefined;

// Read once per process, so an edit needs a restart.
function allDocuments(): KnowledgeDocument[] {
  return (loaded ??= listDocuments());
}

// The same for a wrong path and one outside the allowed sections, so it doesn't reveal what exists.
function noDocument(path: string): Error {
  return new Error(`There is no document at ${path}`);
}

function saw(context: ToolContext | undefined, title: string, chunk: Chunk) {
  context?.sawSection?.({ path: chunk.path, title });
}

// Models may add the slashes of a file path.
const pathSchema = z
  .string()
  .trim()
  .transform((path) => path.replace(/^\/|\/$/g, ""));

// Each set sees only its sections.
export function knowledgeTools(
  sections: readonly Section[] = SECTIONS,
): Tool[] {
  const documents = () =>
    allDocuments().filter(({ section }) => sections.includes(section));

  const read = (path: string): KnowledgeDocument => {
    const document = getDocument(path, documents());
    if (!document) throw noDocument(path);
    return document;
  };

  const listing = (path: string): string[] => {
    if (path === "") {
      return sections.map((section) => {
        const inside = documents().filter((d) => d.section === section);
        return `${section}: ${inside.length} documents`;
      });
    }
    const inside = documents().filter(({ section }) => section === path);
    if (inside.length > 0) return inside.map((d) => `${d.path}: ${d.title}`);
    return chunksOf(read(path)).map((chunk) => chunk.path);
  };

  return [
    tool({
      name: FIND_TOOL,
      description: `Searches the company's documents by meaning, or by words when that isn't available, and returns the paths of the 10 best sections with their scores, best first. It doesn't return their text. Call it first for any question about the company, then call cat on the paths that look right. If none do, call it again with other words.
Examples: "How much can support refund?" → refund limit for support agents. "My order came broken" → damaged item on arrival.`,
      input: z.object({
        query: z
          .string()
          .trim()
          .min(1)
          .max(400)
          .describe("What to look for, in a few words or a question"),
      }),
      run: async ({ query }) => {
        const { mode, matches } = await find(query, getEmbedder(), sections);
        const lines = matches.map(
          ({ path, score }) =>
            `${mode === "meaning" ? score.toFixed(2) : score} ${path}`,
        );
        const found = lines.length > 0 ? lines : ["No section matches."];
        return {
          ok: true,
          output: [`Searched by ${mode}.`, ...found].join("\n"),
        };
      },
    }),
    tool({
      name: "ls",
      description: `Lists what the knowledge base holds: its sections without a path, a section's documents, or a document's headings. Call it when find doesn't return the right place, or to see what else a document covers.
Examples: no path → the sections. "faq" → its documents. "policies/refunds" → its headings.`,
      input: z.object({
        path: pathSchema
          .default("")
          .describe("A section or a document. Leave it out for the sections"),
      }),
      run: async ({ path }) => ({ ok: true, output: listing(path).join("\n") }),
    }),
    tool({
      name: "cat",
      description: `Reads one section of a document by its path#heading, or a whole document by its path. Call it on the paths from find before you answer, because only the text holds the facts. Prefer one section to a whole document.
Examples: "policies/refunds#refund-limits". "policies/refunds".`,
      input: z.object({
        path: pathSchema.pipe(z.string().min(1)).describe("As find returns it"),
      }),
      run: async ({ path }, context) => {
        const document = read(path.split("#", 1)[0]);
        const all = chunksOf(document);
        const chunks = path.includes("#")
          ? all.filter((chunk) => chunk.path === path)
          : all;
        if (chunks.length === 0) {
          throw new Error(
            `${document.path} has no such heading. It has: ${all.map((chunk) => chunk.path).join(", ")}`,
          );
        }
        chunks.forEach((chunk) => saw(context, document.title, chunk));
        const texts = chunks.map((chunk) => `[${chunk.path}]\n${chunk.text}`);
        return {
          ok: true,
          output: [`# ${document.title}`, ...texts].join("\n\n"),
        };
      },
    }),
    tool({
      name: "grep",
      description: `Returns the lines that match a pattern, with their path#heading, in every document or in one. Call it for an exact word, name or number that find misses. The pattern is a regular expression and ignores case.
Examples: "store credit". "\\\\b30 days\\\\b" in "policies/refunds".`,
      input: z.object({
        pattern: z.string().min(1).max(200),
        path: pathSchema
          .optional()
          .describe("A document, such as policies/refunds"),
      }),
      run: async ({ pattern, path }, context) => {
        if (path) read(path);
        const found = grep(pattern, path, documents());
        if (found.length === 0) return { ok: true, output: "No line matches." };
        const shown = found.slice(0, MAX_GREP_LINES);
        for (const { chunk } of shown) {
          saw(context, read(chunk.document).title, chunk);
        }
        const lines = shown.map(
          ({ chunk, line }) =>
            `${chunk.path}: ${line.slice(0, MAX_LINE_CHARS)}`,
        );
        const rest = found.length - shown.length;
        if (rest > 0) {
          lines.push(`${rest} more lines match. Use a narrower pattern.`);
        }
        return { ok: true, output: lines.join("\n") };
      },
    }),
  ];
}
