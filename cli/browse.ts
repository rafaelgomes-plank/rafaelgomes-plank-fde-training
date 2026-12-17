import { parseArgs, styleText } from "node:util";

import { type Action, browse, chromeBrowser } from "@/lib/browser-agent";
import { languageModel } from "@/lib/models";
import { printable } from "@/lib/printable";
import { costOf } from "@/lib/providers";
import { bounds } from "@/lib/web";

const MODEL = "claude-haiku-5-5";
const USAGE = 'Usage: pnpm browse --start <url> "<task>"';

function readArgs() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { start: { type: "string" } },
  });
  const task = positionals.join(" ").trim();
  if (!values.start || !task) throw new Error(USAGE);
  const start = URL.parse(values.start);
  if (!start || !/^(https?|file):$/.test(start.protocol)) {
    throw new Error(`--start must be an http, https or file URL. ${USAGE}`);
  }
  if (start.username || start.password) {
    throw new Error("--start can't contain a user name or password");
  }
  return { start: start.href, task };
}

function oneLine(text: string): string {
  return printable(text).replace(/\s+/g, " ").trim();
}

function printAction({ why, ...action }: Action) {
  const line = oneLine(Object.values(action).join(" "));
  console.log(`${line} ${styleText("dim", `(${oneLine(why)})`)}`);
}

type Run = Awaited<ReturnType<typeof browse>>;

function printResult({ done, text, url, steps }: Run) {
  if (done) return console.log(printable(`\n${text}\nSource: ${url}`));
  for (const { action, outcome } of steps) {
    if (outcome !== "done") console.error(oneLine(`${action}: ${outcome}`));
  }
  console.error(styleText("red", printable(`\n${text}\nEnded at: ${url}`)));
  process.exitCode = 1;
}

function printCost({ usage }: Run) {
  const dollars = costOf(MODEL, usage).toFixed(4);
  const spent = `${usage.input_tokens} tokens in, ${usage.output_tokens} out, $${dollars}`;
  console.log(styleText("dim", spent));
}

async function main() {
  const { start, task } = readArgs();
  const model = languageModel("anthropic", MODEL);
  const browser = await chromeBrowser(bounds(start));
  const run = await browse(task, start, model, browser, {
    on: { action: printAction },
  });
  printResult(run);
  printCost(run);
}

main().catch((error: Error) => {
  console.error(styleText("red", printable(`Error: ${error.message}`)));
  process.exitCode = 1;
});
