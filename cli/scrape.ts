import { parseArgs, styleText } from "node:util";

import { printable, printableJson } from "@/lib/printable";
import { costOf, type Usage } from "@/lib/providers";
import { taskModel } from "@/lib/routing";
import { scrape } from "@/lib/scrape";
import { scrapeCache } from "@/lib/scrape-cache";
import { Supplier } from "@/lib/supplier";

const USAGE = "Usage: pnpm scrape <url> [--pages n] [--fresh]";

// Everything but the records goes to stderr, so stdout can be piped as JSON.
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

function readArgs() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      pages: { type: "string", default: "1" },
      fresh: { type: "boolean", default: false },
    },
  });
  if (positionals.length !== 1) throw new Error(USAGE);
  const pages = Number(values.pages);
  if (!Number.isSafeInteger(pages) || pages < 1) {
    throw new Error(`--pages must be a whole number from 1. ${USAGE}`);
  }
  return { url: positionals[0], pages, fresh: values.fresh };
}

function spent(model: string, usage: Usage): string {
  const dollars = costOf(model, usage).toFixed(4);
  return `${usage.input_tokens} tokens in, ${usage.output_tokens} out, $${dollars}`;
}

async function main() {
  const { url, pages, fresh } = readArgs();
  const model = taskModel("extract");
  const { records, usage, failed } = await scrape(url, Supplier, model, {
    pages,
    cache: scrapeCache({ fresh }),
    note,
  });
  console.log(
    printableJson(records.map(({ record, source }) => ({ ...record, source }))),
  );
  if (records.length === 0) note("No suppliers found");
  note(spent(model.modelId, usage));
  if (failed) fail(`${failed.url}: ${failed.error.message}`);
}

main().catch((error: Error) => fail(error.message));
