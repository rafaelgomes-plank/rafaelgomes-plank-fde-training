import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { LanguageModel } from "ai";
import { z } from "zod";

import { isDocumentKind, KINDS, schemas } from "@/lib/document-model";
import {
  extract,
  type ExtractOptions,
  type FileType,
  type Resolved,
  sourceFromPath,
} from "@/lib/extract";

export const EVAL_DIR = "content/eval/documents";

// What every eval case has: who wrote it, and whether a quick run includes it.
export const caseFields = {
  source: z.enum(["golden", "trace", "synthetic"]),
  smoke: z.literal(true).optional(),
};

export const Labels = z.record(
  z.string(),
  z.object({
    kind: z.enum(KINDS as [string, ...string[]]),
    // Only the fields the document states plainly.
    expected: z.record(z.string(), z.unknown()),
    ...caseFields,
  }),
);

export type Labels = z.infer<typeof Labels>;

export async function readLabels(dir = EVAL_DIR): Promise<Labels> {
  const text = await readFile(join(dir, "expected.json"), "utf8");
  return Labels.parse(JSON.parse(text));
}

function plain(text: string): string {
  return text.toLowerCase().replace(/\s+/g, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function matchesList(expected: unknown[], actual: unknown): boolean {
  if (!Array.isArray(actual)) return false;
  return expected.every((item) => actual.some((got) => matches(item, got)));
}

function matchesRecord(
  expected: Record<string, unknown>,
  actual: unknown,
): boolean {
  if (!isRecord(actual)) return false;
  return Object.entries(expected).every(([key, value]) =>
    matches(value, actual[key]),
  );
}

// A string is right when the extracted one contains it, ignoring case and spacing;
// a list when it holds every expected item; a record when it holds every expected field.
export function matches(expected: unknown, actual: unknown): boolean {
  if (typeof expected === "string") {
    return (
      typeof actual === "string" && plain(actual).includes(plain(expected))
    );
  }
  if (Array.isArray(expected)) return matchesList(expected, actual);
  if (isRecord(expected)) return matchesRecord(expected, actual);
  return expected === actual;
}

export type Score = { right: string[]; wrong: string[] };

export function score(
  expected: Record<string, unknown>,
  data: Record<string, unknown>,
): Score {
  const fields = Object.keys(expected);
  const right = fields.filter((field) => matches(expected[field], data[field]));
  const wrong = fields.filter((field) => !right.includes(field));
  return { right, wrong };
}

// Extracts one labelled document, and compares its fields with the label's.
export async function scoreDocument(
  source: Resolved,
  { kind, expected }: Pick<Labels[string], "kind" | "expected">,
  model: LanguageModel,
  options?: ExtractOptions,
): Promise<Score & { attempts: number; review: string[] }> {
  if (!isDocumentKind(kind)) throw new Error(`unknown kind ${kind}`);
  const result = await extract(source, schemas[kind], model, options);
  return {
    ...score(expected, result.data as Record<string, unknown>),
    attempts: result.attempts,
    review: result.review,
  };
}

export const HEADER = [
  "| Document | Kind | Right | Wrong fields | Attempts | To check |",
  "| --- | --- | --- | --- | --- | --- |",
].join("\n");

export function cell(text: string): string {
  return text.replaceAll("|", "\\|").replace(/\s+/g, " ") || "–";
}

export type Row = {
  document: string;
  kind: string;
  scored: number;
  right: number;
  wrong: string[];
  attempts?: number;
  review: string[];
  error?: string;
};

export function row({
  document,
  kind,
  scored,
  right,
  wrong,
  attempts,
  review,
  error,
}: Row): string {
  const cells = [
    document,
    kind,
    `${right}/${scored}`,
    error ? `failed: ${error}` : wrong.join(", "),
    attempts === undefined ? "" : String(attempts),
    review.join(", "),
  ];
  return `| ${cells.map(cell).join(" | ")} |`;
}

export function totalLine(rows: Row[]): string {
  const right = rows.reduce((sum, { right }) => sum + right, 0);
  const scored = rows.reduce((sum, { scored }) => sum + scored, 0);
  return `**Total: ${right} of ${scored} fields right**`;
}

export type Rendered = { data: Uint8Array; mediaType: FileType };

export type Renderer = {
  // Invoices as PDFs, everything else as images.
  render(html: string, kind: string): Promise<Rendered>;
  close(): Promise<void>;
};

export async function openRenderer(): Promise<Renderer> {
  const { chromium } = await import("playwright-core");
  const chrome = await chromium.launch({ channel: "chrome" });
  // A page per document, so documents render at the same time.
  const draw = async (html: string, kind: string): Promise<Rendered> => {
    const page = await chrome.newPage({
      viewport: { width: 900, height: 1200 },
    });
    try {
      // The documents are local and self-contained: nothing reaches the network.
      await page.route("**/*", (route) =>
        route.request().url().startsWith("data:")
          ? route.continue()
          : route.abort(),
      );
      await page.setContent(html, { waitUntil: "load" });
      if (kind === "invoice") {
        const pdf = await page.pdf({ format: "A4", printBackground: true });
        return { data: pdf, mediaType: "application/pdf" };
      }
      const png = await page.screenshot({ fullPage: true, type: "png" });
      return { data: png, mediaType: "image/png" };
    } finally {
      await page.close();
    }
  };
  return {
    render: draw,
    close: () => chrome.close(),
  };
}

// An HTML document is rendered by Chrome; any other is sent as its text.
export async function evalSource(
  renderer: Renderer,
  document: string,
  kind: string,
): Promise<Resolved> {
  const path = join(EVAL_DIR, document);
  if (!document.endsWith(".html")) {
    return (await sourceFromPath(path)) as Resolved;
  }
  const rendered = await renderer.render(await readFile(path, "utf8"), kind);
  return { type: "file", ...rendered, origin: document };
}
