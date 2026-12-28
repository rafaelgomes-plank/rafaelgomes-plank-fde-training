import "server-only";

import { NoObjectGeneratedError, NoOutputGeneratedError } from "ai";

import { classify } from "@/lib/classify";
import {
  ANSWER_TRACE,
  grade,
  readGolden,
  readIntake,
  type Run,
} from "@/lib/eval";
import { ExtractError, inPool } from "@/lib/extract";
import {
  evalSource,
  openRenderer,
  readLabels,
  scoreDocument,
} from "@/lib/extract-eval";
import { InvalidTriageError, triage } from "@/lib/intake";
import type { Model } from "@/lib/models";
import { CHAT_PROMPT, type ChosenPrompt, leadingPrompt } from "@/lib/prompts";
import { routeModel, routesFor } from "@/lib/routing";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";
import { withTrace } from "@/lib/tracing";

const PARALLEL_DOCUMENTS = 3;

type CaseInfo = { id: string; kind: string; smoke?: true };

export type EvalCase = CaseInfo & {
  // Answers the case with the model and scores it from 0 to 1. Never throws.
  run: (model: Model) => Promise<Run>;
};

type LoadCases = (options: {
  // Whose traces the runs are.
  tenant: string;
  keep: (info: CaseInfo) => boolean;
  // Only the chat uses these.
  prompt?: ChosenPrompt;
  judge?: Model;
}) => Promise<EvalCase[]>;

// The model answered, but with nothing the feature could use.
function isInvalidAnswer(error: unknown): boolean {
  return (
    error instanceof ExtractError ||
    error instanceof InvalidTriageError ||
    NoObjectGeneratedError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error)
  );
}

async function scored(
  tenant: string,
  name: string,
  score: () => Promise<Run>,
): Promise<Run> {
  try {
    return await withTrace({ tenant, name }, score);
  } catch (error) {
    const { message } = error as Error;
    return isInvalidAnswer(error)
      ? { score: 0, reason: message }
      : { error: message };
  }
}

const chatCases: LoadCases = async ({ tenant, keep, ...options }) => {
  const cases = (await readGolden()).filter(keep);
  if (cases.length === 0) return [];
  const judge = options.judge ?? routeModel(routesFor("judge")[0]);
  const prompt =
    options.prompt ?? (await leadingPrompt(CHAT_PROMPT, CUSTOMER_PROMPT));
  return cases.map((golden) => ({
    ...golden,
    run: (model) => grade(golden, prompt, { model, judge }, tenant),
  }));
};

const extractCases: LoadCases = async ({ tenant, keep }) => {
  const labels = Object.entries(await readLabels())
    .map(([id, label]) => ({ id, ...label }))
    .filter(keep);
  if (labels.length === 0) return [];
  const renderer = await openRenderer();
  try {
    return await inPool(labels, PARALLEL_DOCUMENTS, async (label) => {
      const { id, kind, smoke, expected } = label;
      const source = await evalSource(renderer, id, kind);
      const run = (model: Model) =>
        scored(tenant, EVAL_TASKS.extract.trace, async () => {
          const got = await classify(source, model);
          if (got !== kind) {
            return { score: 0, reason: `Read as ${got}.`, hard: true };
          }
          const { right, wrong } = await scoreDocument(source, label, model);
          return {
            score: right.length / Object.keys(expected).length,
            reason: wrong.length > 0 ? `Wrong: ${wrong.join(", ")}.` : "",
          };
        });
      return { id, kind, smoke, run };
    });
  } finally {
    await renderer.close();
  }
};

const triageCases: LoadCases = async ({ tenant, keep }) => {
  const cases = (await readIntake()).map(({ team, ...rest }) => ({
    ...rest,
    kind: team,
  }));
  return cases.filter(keep).map(({ message, priority, ...info }) => ({
    ...info,
    run: (model) =>
      scored(tenant, EVAL_TASKS.triage.trace, async () => {
        const got = await triage(message, model);
        const team = got.team === info.kind ? 0.5 : 0;
        return {
          score: team + (got.priority === priority ? 0.5 : 0),
          reason: `Got ${got.team}, ${got.priority}. Expected ${info.kind}, ${priority}.`,
        };
      }),
  }));
};

export const EVAL_TASKS = {
  chat: { trace: ANSWER_TRACE, load: chatCases },
  extract: { trace: "eval.extract", load: extractCases },
  triage: { trace: "eval.triage", load: triageCases },
};

export type EvalTask = keyof typeof EVAL_TASKS;

export const EVAL_TASK_NAMES = Object.keys(EVAL_TASKS) as EvalTask[];
