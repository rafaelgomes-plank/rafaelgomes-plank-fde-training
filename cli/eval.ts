import { pathToFileURL } from "node:url";
import { parseArgs, styleText } from "node:util";

import { closeDatabase } from "@/lib/db";
import {
  HEADER,
  overallLine,
  type Result,
  resultOf,
  row,
  type Run,
} from "@/lib/eval";
import {
  EVAL_TASK_NAMES,
  type EvalCase,
  EVAL_TASKS,
  type EvalTask,
} from "@/lib/eval-suite";
import { inPool } from "@/lib/extract";
import { ChatUnavailableError, type Model } from "@/lib/models";
import { printable } from "@/lib/printable";
import {
  CHAT_PROMPT,
  type ChosenPrompt,
  leadingPrompt,
  promptVersion,
} from "@/lib/prompts";
import { routeModel, routesFor } from "@/lib/routing";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";

const TENANT = "eval";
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
      task: { type: "string", default: "chat" },
      smoke: { type: "boolean", default: false },
      only: { type: "string" },
      runs: { type: "string", default: DEFAULT_RUNS },
      model: { type: "string" },
      prompt: { type: "string" },
      judge: { type: "string" },
    },
  });
  const { smoke, only, model, prompt, judge } = values;
  const task = oneOf("task", values.task, [...EVAL_TASK_NAMES, "all"]);
  const tasks = task === "all" ? EVAL_TASK_NAMES : [task];
  if (model !== undefined && tasks.length > 1) {
    throw new Error("--model needs a single --task");
  }
  if ((prompt ?? judge) !== undefined && !tasks.includes("chat")) {
    throw new Error("--prompt and --judge apply only to the chat");
  }
  return {
    tasks,
    smoke,
    only,
    runs: parseRuns(values.runs),
    model,
    prompt: prompt === undefined ? undefined : parsePrompt(prompt),
    judge: judge ?? routesFor("judge")[0],
  };
}

type Args = ReturnType<typeof readArgs>;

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
  cases: EvalCase[],
  runs: number,
  model: Model,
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
  const jobs = cases.flatMap((each, i) =>
    Array.from({ length: runs }, (_, run) => ({ each, i, run })),
  );
  await inPool(jobs, PARALLEL_RUNS, async ({ each, i, run }) => {
    graded[i][run] = await each.run(model);
    flush();
  });
  return results;
}

function answers(task: EvalTask, route: string): Model {
  const model = routeModel(route);
  if (task !== "triage" && model.provider === "claude-cli") {
    throw new ChatUnavailableError(
      "claude-cli can't read the documents, so use an anthropic or openai route",
    );
  }
  return model;
}

// Everything a task needs before its first model call.
async function prepare(task: EvalTask, args: Args) {
  const { smoke, only } = args;
  const route = args.model ?? routesFor(task)[0];
  const model = answers(task, route);
  const isChat = task === "chat";
  const prompt = isChat ? await findPrompt(args.prompt) : undefined;
  const cases = await EVAL_TASKS[task].load({
    tenant: TENANT,
    prompt,
    judge: isChat ? routeModel(args.judge) : undefined,
    keep: (info) =>
      (!smoke || info.smoke === true) &&
      (only === undefined ||
        info.id === only ||
        (isChat && info.kind === only)),
  });
  const chat = prompt ? ` with ${prompt.label}, judged by ${args.judge}` : "";
  return { task, model, cases, by: `${route}${chat}` };
}

async function run(argv: string[]) {
  const args = readArgs(argv);
  const suites = await Promise.all(
    args.tasks.map((task) => prepare(task, args)),
  );
  const chosen = suites.filter(({ cases }) => cases.length > 0);
  if (chosen.length === 0) throw new Error("No case matches these options");
  for (const { task, model, cases, by } of chosen) {
    note(
      `Grading ${task}: ${cases.length} cases, ${args.runs} runs each, answered by ${by}`,
    );
    console.log(`\n## ${task}\n\n${HEADER}`);
    const results = await evaluate(cases, args.runs, model);
    console.log(`\n${overallLine(results)}`);
    if (results.some(({ mean }) => mean === undefined)) process.exitCode = 1;
  }
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  await run(argv).catch((error: Error) => fail(error.message));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  void main().finally(closeDatabase);
}
