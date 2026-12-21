import { pathToFileURL } from "node:url";
import { parseArgs, styleText } from "node:util";

import type { LanguageModel } from "ai";

import { isDocumentKind, KINDS, schemas } from "@/lib/document-model";
import {
  extract,
  extractionModel,
  MAX_TEXT_CHARS,
  type Source,
  sourceFromPath,
  type TokenUsage,
} from "@/lib/extract";
import { printable, printableJson } from "@/lib/printable";
import { addUsage, costOf, type Usage } from "@/lib/providers";

const USAGE = `Usage: pnpm extract <file or url> --as ${KINDS.join("|")}`;

// Everything but the record goes to stderr, so stdout can be piped as JSON.
function note(message: string) {
  console.error(
    styleText("dim", printable(message), { stream: process.stderr }),
  );
}

function fail(message: string) {
  const text = printable(`Error: ${message}`);
  console.error(styleText("red", text, { stream: process.stderr }));
  process.exitCode = 1;
}

function readArgs(argv: string[]) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { as: { type: "string" } },
  });
  if (positionals.length !== 1) throw new Error(USAGE);
  const kind = values.as;
  if (kind === undefined) throw new Error(`--as is required. ${USAGE}`);
  if (!isDocumentKind(kind)) {
    throw new Error(`"${kind}" isn't a kind of document. ${USAGE}`);
  }
  return { target: positionals[0], kind };
}

function toSource(target: string): Promise<Source> | Source {
  if (/^https?:\/\//i.test(target)) return { type: "url", url: target };
  return sourceFromPath(target);
}

function meter(model: LanguageModel) {
  const total: Usage & { calls: number } = {
    calls: 0,
    input_tokens: 0,
    output_tokens: 0,
  };
  const spend = ({ inputTokens, outputTokens }: TokenUsage) => {
    total.calls += 1;
    addUsage(total, { input_tokens: inputTokens, output_tokens: outputTokens });
  };
  const report = () => {
    const id = typeof model === "string" ? model : model.modelId;
    const dollars = costOf(id, total).toFixed(4);
    return `${total.calls} calls, ${total.input_tokens} tokens in, ${total.output_tokens} out, $${dollars}`;
  };
  return { spend, report };
}

function printConfidence(confidence: Record<string, number>, review: string[]) {
  for (const [field, score] of Object.entries(confidence)) {
    note(`${field}: ${score.toFixed(2)}`);
  }
  note(
    review.length > 0
      ? `Check: ${review.join(", ")}`
      : "No fields to check: every confidence is at or above the threshold",
  );
}

async function run(argv: string[], makeModel: () => LanguageModel) {
  const { target, kind } = readArgs(argv);
  const model = makeModel();
  const source = await toSource(target);
  const { spend, report } = meter(model);
  try {
    const { data, confidence, review, attempts, cut } = await extract(
      source,
      schemas[kind],
      model,
      { spend },
    );
    console.log(printableJson(data));
    if (cut) {
      note(
        `The document's text was cut at ${MAX_TEXT_CHARS.toLocaleString("en-US")} characters, so fields past that point may be missing`,
      );
    }
    printConfidence(confidence, review);
    if (attempts > 1) note(`It took ${attempts} attempts to match the schema`);
  } finally {
    note(report());
  }
}

// Exits with code 1 on any failure; `--as` is checked before a model is made.
export async function main(
  argv: string[],
  { model = extractionModel }: { model?: () => LanguageModel } = {},
): Promise<void> {
  await run(argv, model).catch((error: Error) => fail(error.message));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  void main(process.argv.slice(2));
}
