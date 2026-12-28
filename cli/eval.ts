import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs, promisify, styleText } from "node:util";

import { closeDatabase } from "@/lib/db";
import {
  figuresOf,
  gate,
  HEADER,
  report,
  type Result,
  resultOf,
  row,
  type Run,
  summaryLine,
  type TaskRun,
  verdict,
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
import { readScoreboard, record, SCOREBOARD_PATH } from "@/lib/scoreboard";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";
import { routeTraces, traceTotals } from "@/lib/tracing";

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
      gate: { type: "boolean", default: false },
      record: { type: "boolean", default: false },
      report: { type: "string" },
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
  if (values.record && (smoke || only !== undefined)) {
    throw new Error("--record needs every case, so drop --smoke and --only");
  }
  return {
    gate: values.gate,
    record: values.record,
    report: values.report,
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
  const hash = prompt && createHash("sha256").update(prompt.text).digest("hex");
  return {
    task,
    model,
    cases,
    route,
    prompt: hash?.slice(0, 7),
    by: `${route}${chat}`,
  };
}

async function git(...args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)("git", args);
  return stdout.trim();
}

async function requireClean() {
  if (await git("status", "--porcelain", "--", ".", `:!${SCOREBOARD_PATH}`)) {
    throw new Error("--record needs every change committed first");
  }
}

async function run(argv: string[]) {
  const args = readArgs(argv);
  if (args.record) await requireClean();
  // The same prompt and search everywhere: the ones in the code.
  if (args.gate || args.record) {
    Object.assign(process.env, {
      DATABASE_URL: "memory://",
      VOYAGE_API_KEY: "",
    });
  }
  const suites = await Promise.all(
    args.tasks.map((task) => prepare(task, args)),
  );
  const chosen = suites.filter(({ cases }) => cases.length > 0);
  if (chosen.length === 0) throw new Error("No case matches these options");
  const recorded = await readScoreboard();
  const spent = async () =>
    args.report === undefined ? 0 : (await traceTotals(24)).dollars;
  const done: TaskRun[] = [];
  for (const { task, model, cases, route, prompt, by } of chosen) {
    note(
      `Grading ${task}: ${cases.length} cases, ${args.runs} runs each, answered by ${by}`,
    );
    console.log(`\n## ${task}\n\n${HEADER}`);
    const since = new Date();
    const before = await spent();
    const results = await evaluate(cases, args.runs, model);
    console.log(`\n${summaryLine(results)}`);
    const entry = recorded.findLast((each) => each.task === task);
    const { trace } = EVAL_TASKS[task];
    const call = { tenant: TENANT, name: trace, model: model.modelId };
    done.push({
      task,
      results,
      runs: args.runs,
      dollars: (await spent()) - before,
      p95: args.report === undefined ? 0 : (await routeTraces(call, since)).p95,
      last: entry && {
        ...(args.smoke ? entry.smoke : entry),
        commit: entry.commit,
      },
    });
    if (results.some(({ mean }) => mean === undefined)) {
      process.exitCode = 1;
      if (args.record) note(`Not recorded: a ${task} case has no score`);
      continue;
    }
    if (!args.record) continue;
    await record({
      date: new Date().toISOString(),
      commit: await git("rev-parse", "--short", "HEAD"),
      task,
      route,
      prompt,
      runs: args.runs,
      ...figuresOf(results),
      smoke: figuresOf(results.filter(({ smoke }) => smoke)),
    });
  }
  if (args.report !== undefined) {
    await writeFile(args.report, `${report(done)}\n`);
  }
  if (!args.gate) return;
  console.log(`\n${verdict(done)}`);
  if (done.some((each) => gate(each).failures.length > 0)) process.exitCode = 1;
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  await run(argv).catch((error: Error) => fail(error.message));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  void main().finally(closeDatabase);
}
