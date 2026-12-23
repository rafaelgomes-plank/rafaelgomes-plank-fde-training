import { pathToFileURL } from "node:url";
import { styleText } from "node:util";

import type { LanguageModel } from "ai";

import { isDocumentKind, schemas } from "@/lib/document-model";
import {
  extract,
  extractionModel,
  inPool,
  type TokenUsage,
} from "@/lib/extract";
import {
  evalSource,
  HEADER,
  openRenderer,
  readLabels,
  type Renderer,
  row,
  type Row,
  score,
  totalLine,
} from "@/lib/extract-eval";
import { printable } from "@/lib/printable";
import { costOf } from "@/lib/providers";

// Documents extracted at the same time.
const PARALLEL_DOCUMENTS = 3;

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

const total: TokenUsage & { calls: number } = {
  calls: 0,
  inputTokens: 0,
  outputTokens: 0,
};

function spend({ inputTokens, outputTokens }: TokenUsage) {
  total.calls += 1;
  total.inputTokens += inputTokens;
  total.outputTokens += outputTokens;
}

// A document that fails counts as every scored field wrong, so the total stays honest.
async function evaluate(
  renderer: Renderer,
  model: LanguageModel,
  document: string,
  kind: string,
  expected: Record<string, unknown>,
): Promise<Row> {
  const scored = Object.keys(expected).length;
  const base = { document, kind, scored, review: [] };
  if (!isDocumentKind(kind)) {
    return { ...base, right: 0, wrong: [], error: `unknown kind ${kind}` };
  }
  try {
    const source = await evalSource(renderer, document, kind);
    const result = await extract(source, schemas[kind], model, { spend });
    const { right, wrong } = score(
      expected,
      result.data as Record<string, unknown>,
    );
    return {
      ...base,
      right: right.length,
      wrong,
      attempts: result.attempts,
      review: result.review,
    };
  } catch (error) {
    return { ...base, right: 0, wrong: [], error: (error as Error).message };
  }
}

async function run() {
  const model = extractionModel();
  const labels = await readLabels();
  const renderer = await openRenderer();
  try {
    console.log(HEADER);
    const entries = Object.entries(labels);
    const finished: Row[] = [];
    let printed = 0;
    // Each row prints once every row before it is done, keeping the labels' order.
    const flush = () => {
      while (finished[printed])
        console.log(printable(row(finished[printed++])));
    };
    // evaluate turns a failure into its row, so one document can't stop the rest.
    const rows = await inPool(
      entries.map((entry, i) => ({ entry, i })),
      PARALLEL_DOCUMENTS,
      async ({ entry: [document, { kind, expected }], i }) => {
        note(`Extracting ${document}`);
        finished[i] = await evaluate(renderer, model, document, kind, expected);
        flush();
        return finished[i];
      },
    );
    console.log(`\n${totalLine(rows)}`);
    // Wrong fields are a score; a failed document is a broken run.
    if (rows.some(({ error }) => error !== undefined)) process.exitCode = 1;
  } finally {
    await renderer.close();
    const id = typeof model === "string" ? model : model.modelId;
    const usage = {
      input_tokens: total.inputTokens,
      output_tokens: total.outputTokens,
    };
    note(
      `${total.calls} calls, ${usage.input_tokens} tokens in, ${usage.output_tokens} out, $${costOf(id, usage).toFixed(4)}`,
    );
  }
}

export async function main(): Promise<void> {
  await run().catch((error: Error) => fail(error.message));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  void main();
}
