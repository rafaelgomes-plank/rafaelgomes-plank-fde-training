import { createInterface } from "node:readline/promises";
import { parseArgs, styleText } from "node:util";

import { type Action, browse, chromeBrowser } from "@/lib/browser-agent";
import { languageModel, priceOf } from "@/lib/models";
import { printable } from "@/lib/printable";
import { priced } from "@/lib/session";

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
  return { start: start.href, task };
}

let waited = 0;

async function approve(method: string, url: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const began = Date.now();
  const { stdin: input, stdout: output } = process;
  const terminal = createInterface({ input, output });
  // Ctrl+C ends the command, and closing the input counts as a no.
  terminal.on("SIGINT", () => process.kill(process.pid, "SIGINT"));
  const closed = new Promise<string>((resolve) =>
    terminal.on("close", () => resolve("")),
  );
  const question = printable(`Send ${method} ${url}? (y/N) `);
  const answer = await Promise.race([terminal.question(question), closed]);
  terminal.close();
  waited += Date.now() - began;
  return answer.trim().toLowerCase() === "y";
}

function oneLine(text: string): string {
  return printable(text).replace(/\s+/g, " ").trim();
}

function printAction({ why, ...action }: Action) {
  const line = oneLine(Object.values(action).join(" "));
  console.log(`${line} ${styleText("dim", `(${oneLine(why)})`)}`);
}

async function main() {
  const { start, task } = readArgs();
  const model = languageModel("anthropic", MODEL);
  const browser = await chromeBrowser(start, approve);
  const { done, text, url, steps, usage } = await browse(
    task,
    start,
    model,
    browser,
    {
      on: printAction,
      waited: () => waited,
    },
  );
  if (done) console.log(printable(`\n${text}\nSource: ${url}`));
  if (!done) {
    for (const { action, outcome } of steps) {
      if (outcome !== "done") console.error(oneLine(`${action}: ${outcome}`));
    }
    console.error(styleText("red", printable(`\n${text}\nEnded at: ${url}`)));
    process.exitCode = 1;
  }
  const dollars = priced(priceOf(MODEL), usage).toFixed(4);
  const spent = `${usage.input_tokens} tokens in, ${usage.output_tokens} out, $${dollars}`;
  console.log(styleText("dim", spent));
}

main().catch((error: Error) => {
  console.error(styleText("red", printable(`Error: ${error.message}`)));
  process.exitCode = 1;
});
