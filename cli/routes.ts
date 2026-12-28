import { pathToFileURL } from "node:url";
import { parseArgs, styleText } from "node:util";

import { closeDatabase, query } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { stats, type Stats } from "@/lib/eval";
import {
  EVAL_TASK_NAMES,
  EVAL_TASKS,
  type EvalCase,
  type EvalTask,
} from "@/lib/eval-suite";
import { inPool } from "@/lib/extract";
import { cell } from "@/lib/extract-eval";
import { printable } from "@/lib/printable";
import { routeModel } from "@/lib/routing";
import { type RouteTraces, routeTraces } from "@/lib/tracing";

const TENANT = "routes";
const DEFAULT_RUNS = "2";
const MAX_RUNS = 10;
// Rows measured at the same time, and cases within each.
const PARALLEL_ROWS = 4;
const PARALLEL_CASES = 3;

const KEYS = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
} as const;

type Provider = keyof typeof KEYS;

type Measured = Stats & RouteTraces & { cases: number };

async function measure(
  task: EvalTask,
  route: string,
  cases: EvalCase[],
  since: Date,
): Promise<Measured> {
  const model = routeModel(route);
  const { trace } = EVAL_TASKS[task];
  const scores = await inPool(cases, PARALLEL_CASES, async ({ run }) => {
    const got = await run(model);
    if ("error" in got) throw new Error(got.error);
    return got.score;
  });
  const traces = await routeTraces(
    { tenant: TENANT, name: trace, model: model.modelId },
    since,
  );
  return { ...stats(scores), ...traces, cases: cases.length };
}

function line(cells: string[]): string {
  return `| ${cells.map((text) => cell(printable(text))).join(" | ")} |`;
}

const COLUMNS = [
  "Task",
  "Route",
  "Score",
  "Deviation",
  "$ per case",
  "p95",
  "Calls",
];

function measures({ mean, deviation, dollars, cases, p95, calls }: Measured) {
  return [
    mean.toFixed(3),
    deviation.toFixed(3),
    `$${(dollars / cases).toFixed(5)}`,
    `${(p95 / 1000).toFixed(1)} s`,
    String(calls),
  ];
}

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

function chosen<T extends string>(
  flag: string,
  value: string | undefined,
  allowed: T[],
): T[] {
  if (value === undefined) return allowed;
  const found = allowed.filter((option) => option === value);
  if (found.length > 0) return found;
  throw new Error(`--${flag} must be ${allowed.join(" or ")}, not "${value}"`);
}

function readArgs(argv: string[]) {
  const { values } = parseArgs({
    args: argv,
    options: {
      task: { type: "string" },
      provider: { type: "string" },
      runs: { type: "string", default: DEFAULT_RUNS },
    },
  });
  const runs = Number(values.runs);
  if (!/^\d+$/.test(values.runs) || runs < 1 || runs > MAX_RUNS) {
    throw new Error(
      `--runs must be a whole number from 1 to ${MAX_RUNS}, not "${values.runs}"`,
    );
  }
  return {
    tasks: chosen("task", values.task, EVAL_TASK_NAMES),
    providers: chosen(
      "provider",
      values.provider,
      Object.keys(KEYS) as Provider[],
    ),
    runs,
  };
}

async function run(argv: string[]) {
  const { tasks, providers, runs } = readArgs(argv);
  // The database's clock, which also dates the traces.
  const [{ since }] = await query<{ since: Date }>("SELECT now() AS since");
  const rows = tasks.flatMap((task) => {
    let loading: Promise<EvalCase[]> | undefined;
    const load = () =>
      (loading ??= EVAL_TASKS[task].load({ tenant: TENANT, keep: () => true }));
    return providers.flatMap((provider) =>
      ["small", "large"].map((size) => ({
        task,
        provider,
        route: `${provider}/${size}`,
        load,
      })),
    );
  });
  const lines = await inPool(
    rows,
    PARALLEL_ROWS,
    async ({ task, provider, route, load }) => {
      if (!getEnv()[KEYS[provider]])
        return line([task, route, "no key", "", "", "", ""]);
      try {
        const cases = await load();
        const repeated = Array.from({ length: runs }, () => cases).flat();
        const measured = await measure(task, route, repeated, since);
        note(`${task} on ${route}: ${measured.cases} scores`);
        return line([task, route, ...measures(measured)]);
      } catch (error) {
        process.exitCode = 1;
        const failed = `failed: ${(error as Error).message}`;
        return line([task, route, failed, "", "", "", ""]);
      }
    },
  );
  console.log(
    [line(COLUMNS), line(COLUMNS.map(() => "---")), ...lines].join("\n"),
  );
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  await run(argv).catch((error: Error) => fail(error.message));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  void main().finally(closeDatabase);
}
