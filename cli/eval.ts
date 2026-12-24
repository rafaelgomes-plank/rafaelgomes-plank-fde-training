import { parseArgs, styleText } from "node:util";

import { closeDatabase } from "@/lib/db";
import {
  EVAL_KINDS,
  type Golden,
  grade,
  HEADER,
  overallLine,
  readGolden,
  type Result,
  resultOf,
  row,
  type Run,
} from "@/lib/eval";
import { inPool } from "@/lib/extract";
import { ChatUnavailableError } from "@/lib/models";
import { printable } from "@/lib/printable";
import {
  CHAT_PROMPT,
  type ChosenPrompt,
  leadingPrompt,
  promptVersion,
} from "@/lib/prompts";
import { routeModel, routesFor } from "@/lib/routing";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";

const DEFAULT_RUNS = "3";
const MAX_RUNS = 10;
// Replies graded at the same time.
const PARALLEL_RUNS = 4;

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

function oneOf<T extends string>(
  flag: string,
  value: string,
  allowed: readonly T[],
): T {
  const found = allowed.find((option) => option === value);
  if (!found) {
    throw new Error(
      `--${flag} must be ${allowed.join(" or ")}, not "${value}"`,
    );
  }
  return found;
}

function parseRuns(value: string): number {
  const runs = Number(value);
  if (!/^\d+$/.test(value) || runs < 1 || runs > MAX_RUNS) {
    throw new Error(
      `--runs must be a whole number from 1 to ${MAX_RUNS}, not "${value}"`,
    );
  }
  return runs;
}

type PromptName = { name: string; version: number };

function parsePrompt(value: string): PromptName {
  // 9 digits at most, so the number fits the column.
  const [, name, version] = /^(.+)@(\d{1,9})$/.exec(value) ?? [];
  if (!name) {
    throw new Error(`--prompt must look like ${CHAT_PROMPT}@2, not "${value}"`);
  }
  return { name, version: Number(version) };
}

function readArgs(argv: string[]) {
  const { values } = parseArgs({
    args: argv,
    options: {
      prompt: { type: "string" },
      runs: { type: "string", default: DEFAULT_RUNS },
      only: { type: "string" },
      model: { type: "string" },
      judge: { type: "string" },
    },
  });
  return {
    prompt:
      values.prompt === undefined ? undefined : parsePrompt(values.prompt),
    runs: parseRuns(values.runs),
    only:
      values.only === undefined
        ? undefined
        : oneOf("only", values.only, EVAL_KINDS),
    model: values.model ?? routesFor("chat")[0],
    judge: values.judge ?? routesFor("judge")[0],
  };
}

async function findPrompt(wanted?: PromptName): Promise<ChosenPrompt> {
  if (!wanted) return leadingPrompt(CHAT_PROMPT, CUSTOMER_PROMPT);
  const found = await promptVersion(wanted.name, wanted.version);
  if (!found) {
    throw new Error(`There is no prompt ${wanted.name}@${wanted.version}`);
  }
  return found;
}

// Runs every case, and prints each row once the rows before it are done.
async function evaluate(
  cases: Golden[],
  runs: number,
  gradeOnce: (golden: Golden) => Promise<Run>,
): Promise<Result[]> {
  const graded = cases.map((): Run[] => []);
  const results: Result[] = [];
  const flush = () => {
    while (
      results.length < cases.length &&
      Object.keys(graded[results.length]).length === runs
    ) {
      const i = results.length;
      results.push(resultOf(cases[i], graded[i]));
      console.log(printable(row(results[i])));
    }
  };
  const jobs = cases.flatMap((golden, i) =>
    Array.from({ length: runs }, (_, run) => ({ golden, i, run })),
  );
  await inPool(jobs, PARALLEL_RUNS, async ({ golden, i, run }) => {
    graded[i][run] = await gradeOnce(golden);
    flush();
  });
  return results;
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  const models = {
    model: routeModel(args.model),
    judge: routeModel(args.judge),
  };
  if (models.model.provider === "claude-cli") {
    throw new ChatUnavailableError(
      "claude-cli can't read the documents, so give --model an anthropic or openai route",
    );
  }
  const cases = (await readGolden()).filter(
    ({ kind }) => !args.only || kind === args.only,
  );
  const prompt = await findPrompt(args.prompt);
  note(
    `Grading ${prompt.label}: ${cases.length} cases, ${args.runs} runs each, answered by ${args.model} and judged by ${args.judge}`,
  );
  console.log(HEADER);
  const results = await evaluate(cases, args.runs, (golden) =>
    grade(golden, prompt, models),
  );
  console.log(`\n${overallLine(results)}`);
  if (results.some(({ mean }) => mean === undefined)) process.exitCode = 1;
}

main()
  .catch((error: Error) => fail(error.message))
  .finally(closeDatabase);
