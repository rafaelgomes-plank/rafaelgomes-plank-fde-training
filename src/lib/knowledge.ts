import "server-only";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

import matter from "gray-matter";
import { z } from "zod";

import { query } from "@/lib/db";
import { type Embedder, EmbeddingError } from "@/lib/embeddings";

export const SECTIONS = ["policies", "manuals", "it", "faq", "people"] as const;

export type Section = (typeof SECTIONS)[number];

const DOCUMENT_FILE = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

// YAML parses an unquoted date as a Date, a quoted one as a string.
const updatedSchema = z
  .union([z.date(), z.iso.date()])
  .transform((value) =>
    typeof value === "string" ? value : value.toISOString().slice(0, 10),
  );

const frontMatterSchema = z.object({
  title: z.string().trim().min(1),
  owner: z.string().trim().min(1),
  updated: updatedSchema,
  summary: z.string().trim().min(1).optional(),
});

export type KnowledgeDocument = z.infer<typeof frontMatterSchema> & {
  // Such as "policies/refunds".
  path: string;
  section: Section;
  slug: string;
  body: string;
};

export type Chunk = {
  // Such as "policies/refunds#refund-limits".
  path: string;
  document: string;
  section: Section;
  heading: string;
  // The section's Markdown, with its heading.
  text: string;
};

export class DocumentFileError extends Error {
  constructor(file: string, reason: string) {
    super(`Invalid knowledge base file ${file}: ${reason}`);
    this.name = "DocumentFileError";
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

function readFrontMatter(file: string, source: string) {
  try {
    return matter(source, { engines: FRONT_MATTER_ENGINES });
  } catch (error) {
    throw new DocumentFileError(
      file,
      error instanceof Error ? error.message : String(error),
    );
  }
}

function anchorOf(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
}

// The body cut before each `##` heading that isn't inside a code block.
function splitSections(body: string): string[] {
  const parts: string[][] = [[]];
  let fenced = false;
  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (!fenced && line.startsWith("## ")) parts.push([]);
    parts[parts.length - 1].push(line);
  }
  return parts.map((lines) => lines.join("\n").trim()).filter(Boolean);
}

export function chunksOf({
  path,
  section,
  body,
}: Pick<KnowledgeDocument, "path" | "section" | "body">): Chunk[] {
  return splitSections(body).map((text) => {
    const heading = text.split("\n", 1)[0].replace(/^##\s+/, "");
    return {
      path: `${path}#${anchorOf(heading)}`,
      document: path,
      section,
      heading,
      text,
    };
  });
}

// Search returns and cites headings, so text outside one couldn't be found.
function checkHeadings(file: string, document: KnowledgeDocument) {
  if (!document.body.startsWith("## ")) {
    throw new DocumentFileError(file, "the body must start with a ## heading");
  }
  const paths = chunksOf(document).map(({ path }) => path);
  const repeated = paths.find((path, i) => paths.indexOf(path) !== i);
  if (repeated) {
    throw new DocumentFileError(file, `two headings share ${repeated}`);
  }
}

export type DocumentFile = {
  section: Section;
  fileName: string;
  source: string;
};

export function parseDocument({
  section,
  fileName,
  source,
}: DocumentFile): KnowledgeDocument {
  const file = `${section}/${fileName}`;
  const slug = DOCUMENT_FILE.exec(fileName)?.[1];
  if (!slug) {
    throw new DocumentFileError(
      file,
      "the name must be a lowercase, hyphenated slug ending in .md",
    );
  }
  const { data, content } = readFrontMatter(file, source);
  const result = frontMatterSchema.safeParse(data);
  if (!result.success) {
    throw new DocumentFileError(file, z.prettifyError(result.error));
  }
  const document = {
    ...result.data,
    path: `${section}/${slug}`,
    section,
    slug,
    body: content.trim(),
  };
  checkHeadings(file, document);
  return document;
}

// Notes for agents, not documents.
const IGNORED_FILES = new Set(["CLAUDE.md", "AGENTS.md"]);

// Throws on an invalid file, so a broken document fails the build.
export function parseDocuments(files: DocumentFile[]): KnowledgeDocument[] {
  return files
    .filter(
      ({ fileName }) => /\.md$/i.test(fileName) && !IGNORED_FILES.has(fileName),
    )
    .map(parseDocument)
    .sort((a, b) => a.title.localeCompare(b.title, "en"));
}

function readSection(section: Section): DocumentFile[] {
  const folder = join(process.cwd(), "content", "knowledge", section);
  return readdirSync(folder).map((fileName) => ({
    section,
    fileName,
    source: readFileSync(join(folder, fileName), "utf8"),
  }));
}

// Grouped by section, then sorted by title.
export function listDocuments(
  sections: readonly Section[] = SECTIONS,
): KnowledgeDocument[] {
  return sections.flatMap((section) => parseDocuments(readSection(section)));
}

// Matched in memory, so a path from a model never becomes a file path.
export function getDocument(
  path: string,
  documents = listDocuments(),
): KnowledgeDocument | undefined {
  return documents.find((document) => document.path === path);
}

// What is indexed: the title gives each section the context of its document.
function indexedText(document: KnowledgeDocument, chunk: Chunk): string {
  return `${document.title}\n\n${chunk.text}`;
}

type IndexedRow = { path: string; document: string; content: string };

type StoredRow = IndexedRow & { embedded: boolean };

function isCurrent(rows: IndexedRow[], stored: StoredRow[], embeds: boolean) {
  if (rows.length !== stored.length) return false;
  const byPath = new Map(stored.map((row) => [row.path, row]));
  return rows.every(({ path, content }) => {
    const row = byPath.get(path);
    return row?.content === content && (row.embedded || !embeds);
  });
}

async function embedAll(embedder: Embedder | undefined, texts: string[]) {
  if (!embedder || texts.length === 0) return [];
  return embedder(texts, "document");
}

// One statement, so a search never sees half an update.
async function replaceChunks(rows: object[], documents: string[]) {
  await query(
    `WITH incoming AS (
       SELECT * FROM jsonb_to_recordset($1::text::jsonb)
         AS row(path text, document text, section text, content text, embedding text)
     ), removed AS (
       DELETE FROM chunks
       WHERE document IN (SELECT jsonb_array_elements_text($2::text::jsonb))
         AND path NOT IN (SELECT path FROM incoming)
     )
     INSERT INTO chunks (path, document, section, content, embedding)
     SELECT path, document, section, content, embedding::vector FROM incoming
     ON CONFLICT (path) DO UPDATE SET
       content = excluded.content, embedding = excluded.embedding`,
    [JSON.stringify(rows), JSON.stringify(documents)],
  );
}

export type IndexReport = {
  documents: number;
  chunks: number;
  // Documents whose chunks were written or removed.
  changed: string[];
};

// Writes only the documents that changed. With an embedder, also those without embeddings.
export async function indexKnowledge(
  embedder?: Embedder,
  documents = listDocuments(),
): Promise<IndexReport> {
  const rows = documents.flatMap((document) =>
    chunksOf(document).map((chunk) => ({
      path: chunk.path,
      document: document.path,
      section: document.section as string,
      content: indexedText(document, chunk),
    })),
  );
  const stored = Map.groupBy(
    await query<StoredRow>(
      `SELECT path, document, content, embedding IS NOT NULL AS embedded
       FROM chunks`,
    ),
    ({ document }) => document,
  );
  const incoming = Map.groupBy(rows, ({ document }) => document);
  const changed = [...new Set([...incoming.keys(), ...stored.keys()])].filter(
    (path) =>
      !isCurrent(
        incoming.get(path) ?? [],
        stored.get(path) ?? [],
        embedder !== undefined,
      ),
  );
  const report = { documents: documents.length, chunks: rows.length, changed };
  if (changed.length === 0) return report;

  const writing = changed.flatMap((path) => incoming.get(path) ?? []);
  // Before any write, so a failure keeps the old index.
  const vectors = await embedAll(
    embedder,
    writing.map(({ content }) => content),
  );
  await replaceChunks(
    writing.map((row, i) => ({
      ...row,
      embedding: vectors[i] && JSON.stringify(vectors[i]),
    })),
    changed,
  );
  forgetIndexSize();
  return report;
}

export type SearchMode = "meaning" | "words";

export type Match = {
  path: string;
  // The document's title and the section's text, as indexed.
  content: string;
  // By meaning, the cosine similarity. By words, how many of the question's words match.
  score: number;
};

export type SearchResult = { mode: SearchMode; matches: Match[] };

function warnEmbedding(error: unknown) {
  if (!(error instanceof EmbeddingError)) throw error;
  console.warn(`Searching by words only. ${error.message}`);
}

type IndexSize = { chunks: number; embedded: number };

// Short, because `pnpm knowledge:index` changes the index from another process.
const SIZE_TTL_MS = 60_000;

let remembered: { size: IndexSize; until: number } | undefined;

export function forgetIndexSize() {
  remembered = undefined;
}

async function indexSize(): Promise<IndexSize> {
  if (remembered && Date.now() < remembered.until) return remembered.size;
  const size = await countChunks();
  // An empty index is about to be built.
  if (size.chunks > 0) remembered = { size, until: Date.now() + SIZE_TTL_MS };
  return size;
}

async function countChunks(): Promise<IndexSize> {
  const [size] = await query<IndexSize>(
    `SELECT count(*)::int AS chunks, count(embedding)::int AS embedded
     FROM chunks`,
  );
  return size;
}

function hasAllEmbedded({ chunks, embedded }: IndexSize): boolean {
  return embedded === chunks;
}

async function firstIndex(embedder: Embedder | undefined) {
  try {
    await indexKnowledge(embedder);
  } catch (error) {
    warnEmbedding(error);
    await indexKnowledge();
  }
}

let building: Promise<void> | undefined;

// Searches that start together share one build.
function buildOnce(embedder: Embedder | undefined): Promise<void> {
  building ??= firstIndex(embedder).finally(() => {
    building = undefined;
  });
  return building;
}

// Builds an empty index, then says if every chunk has an embedding.
async function hasEmbeddings(embedder: Embedder | undefined): Promise<boolean> {
  const size = await indexSize();
  if (size.chunks > 0) return hasAllEmbedded(size);
  await buildOnce(embedder);
  return hasAllEmbedded(await indexSize());
}

// Undefined when the embedder fails.
async function embedQuestion(
  question: string,
  embedder: Embedder,
): Promise<number[] | undefined> {
  try {
    const [vector] = await embedder([question], "query");
    return vector;
  } catch (error) {
    warnEmbedding(error);
    return undefined;
  }
}

const IN_SECTIONS =
  "section IN (SELECT jsonb_array_elements_text($2::text::jsonb))";

function byMeaning(vector: number[], sections: string, limit: number) {
  return query<Match>(
    `SELECT path, content, 1 - (embedding <=> $1::text::vector) AS score
     FROM chunks
     WHERE embedding IS NOT NULL AND ${IN_SECTIONS}
     ORDER BY embedding <=> $1::text::vector, path
     LIMIT $3::int`,
    [JSON.stringify(vector), sections, limit],
  );
}

// Postgres stems the words and drops common ones, such as "the".
function byWords(question: string, sections: string, limit: number) {
  return query<Match>(
    `WITH question AS (
       SELECT terms,
         (SELECT string_agg(array_to_tsvector(ARRAY[term])::text, ' | ') FROM unnest(terms) AS term)::tsquery AS any_term
       FROM (SELECT tsvector_to_array(to_tsvector('english', $1::text)) AS terms) AS parsed
     )
     SELECT path, content,
       (SELECT count(*)::int FROM unnest(tsvector_to_array(words)) AS word
        WHERE word = ANY(terms)) AS score
     FROM chunks, question
     WHERE words @@ any_term AND ${IN_SECTIONS}
     ORDER BY score DESC, ts_rank(words, any_term, 1) DESC, path
     LIMIT $3::int`,
    [question, sections, limit],
  );
}

export async function find(
  question: string,
  embedder: Embedder | undefined,
  sections: readonly Section[] = SECTIONS,
  limit = 10,
): Promise<SearchResult> {
  const embedded = await hasEmbeddings(embedder);
  const allowed = JSON.stringify(sections);
  const vector =
    embedder && embedded ? await embedQuestion(question, embedder) : undefined;
  if (vector) {
    const matches = await byMeaning(vector, allowed, limit);
    return { mode: "meaning", matches };
  }
  return { mode: "words", matches: await byWords(question, allowed, limit) };
}

export class PatternError extends Error {}

const PATTERN_TIMEOUT_MS = 200;

function toRegExp(pattern: string): RegExp {
  try {
    return new RegExp(pattern, "i");
  } catch (error) {
    throw new PatternError((error as Error).message);
  }
}

// A model's pattern can backtrack for minutes; only `vm` can stop it.
function testLines(expression: RegExp, lines: string[]): boolean[] {
  try {
    return runInNewContext(
      "lines.map((line) => expression.test(line))",
      { expression, lines },
      { timeout: PATTERN_TIMEOUT_MS },
    );
  } catch {
    throw new PatternError("the pattern takes too long. Use a simpler one");
  }
}

export type GrepMatch = { chunk: Chunk; line: string };

// Searches the raw text, ignoring case.
export function grep(
  pattern: string,
  path?: string,
  documents = listDocuments(),
): GrepMatch[] {
  const expression = toRegExp(pattern);
  const lines = documents
    .filter((document) => path === undefined || document.path === path)
    .flatMap(chunksOf)
    .flatMap((chunk) =>
      chunk.text
        .split("\n")
        .map((line) => ({ chunk, line: line.trim() }))
        .filter(({ line }) => line !== ""),
    );
  const matched = testLines(
    expression,
    lines.map(({ line }) => line),
  );
  return lines.filter((_, i) => matched[i]);
}
