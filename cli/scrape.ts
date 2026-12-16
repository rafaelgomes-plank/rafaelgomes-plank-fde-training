import { parseArgs, styleText } from "node:util";

import { languageModel, priceOf } from "@/lib/models";
import { printable, printableJson } from "@/lib/printable";
import type { Usage } from "@/lib/providers";
import { scrape } from "@/lib/scrape";
import { scrapeCache } from "@/lib/scrape-cache";
import { priced } from "@/lib/session";
import { Supplier } from "@/lib/supplier";

const MODEL = "claude-haiku-5-5";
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

function spent(usage: Usage): string {
  const dollars = priced(priceOf(MODEL), usage).toFixed(4);
  return `${usage.input_tokens} tokens in, ${usage.output_tokens} out, $${dollars}`;
}

async function main() {
  const { url, pages, fresh } = readArgs();
  const model = languageModel("anthropic", MODEL);
  const { records, usage, failed } = await scrape(url, Supplier, model, {
    pages,
    cache: scrapeCache({ fresh }),
    note,
  });
  console.log(
    printableJson(records.map(({ record, source }) => ({ ...record, source }))),
  );
  if (records.length === 0) note("No suppliers found");
  note(spent(usage));
  if (failed) fail(`${failed.url}: ${failed.error.message}`);
}

main().catch((error: Error) => fail(error.message));
