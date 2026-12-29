import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, styleText } from "node:util";

import { generateText, Output } from "ai";
import { z } from "zod";

import { customer } from "@/lib/customer";
import { dataBlock } from "@/lib/data-block";
import { closeDatabase } from "@/lib/db";
import { KINDS, schemas } from "@/lib/document-model";
import { readGolden, readIntake } from "@/lib/eval";
import { EVAL_TASK_NAMES, type EvalTask } from "@/lib/eval-suite";
import { inPool } from "@/lib/extract";
import { readLabels } from "@/lib/extract-eval";
import { Triage } from "@/lib/intake";
import { listDocuments } from "@/lib/knowledge";
import type { Model } from "@/lib/models";
import { printable } from "@/lib/printable";
import { REQUEST_PRIORITIES, REQUEST_TEAMS } from "@/lib/request-model";
import { listRequests } from "@/lib/requests";
import { routeModel, routesFor } from "@/lib/routing";
import { withTrace } from "@/lib/tracing";

const CANDIDATES_DIR = "content/eval/candidates";

const PARALLEL_CASES = 4;
const MAX_TOKENS = 8192;
const TIMEOUT_MS = 180_000;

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

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const CaseId = z
  .string()
  .transform(slug)
  .describe("A short name for the case, in kebab-case.");

async function write<T extends z.ZodType>(
  model: Model,
  schema: T,
  instructions: string,
  data: Record<string, unknown>,
): Promise<z.output<T>> {
  const { output } = await generateText({
    model,
    instructions,
    prompt: Object.entries(data)
      .map(([tag, value]) => dataBlock(tag, value))
      .join("\n\n"),
    output: Output.object({ schema }),
    maxOutputTokens: MAX_TOKENS,
    abortSignal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return output as z.output<T>;
}

const ChatCandidate = z.object({
  id: CaseId,
  question: z.string(),
  criteria: z.array(z.string()),
});

const CHAT_INSTRUCTIONS = `You write one test case for ${customer.assistant}, the assistant of ${customer.company.name}, from the company document in <document>. A judge who can't see the document will grade the reply against your criteria.

- question: what a customer or an employee would really type when they need one or two facts from this document. Describe their situation in their own words, and don't name the document or copy its phrases. Prefer a question where a careless reader would get it wrong, such as one that meets an exception or falls just past a limit.
- criteria: 1 to 3 short sentences, each one fact that the question asks for, such as "Says the link works for 1 hour." The last one is "Cites <path>.", with the document's path.`;

async function chatCandidates(model: Model, count: number) {
  const golden = JSON.stringify(await readGolden());
  const documents = listDocuments(["faq", "policies"]);
  const isCited = ({ path }: { path: string }) => golden.includes(path);
  const ordered = [
    ...documents.filter((document) => !isCited(document)),
    ...documents.filter(isCited),
  ];
  if (count > ordered.length) {
    note(`There are only ${ordered.length} documents, one case for each`);
  }
  return inPool(
    ordered.slice(0, count),
    PARALLEL_CASES,
    async ({ path, title, body }) => ({
      ...(await write(model, ChatCandidate, CHAT_INSTRUCTIONS, {
        document: { path, title, body },
      })),
      kind: "answer",
      mustNotContain: [],
      source: "synthetic",
    }),
  );
}

const TriageCandidate = z.object({ id: CaseId, message: z.string() });

const TRIAGE_INSTRUCTIONS = `You write one message that someone sends to ${customer.assistant}, the assistant of ${customer.company.name}, to test how it sorts requests. The company ${customer.company.does}.

The rules for the team:
${Triage.shape.team.description}

The rules for the priority:
${Triage.shape.priority.description}

- Under these rules, the message must belong to the team and the priority in <labels>, and to no other.
- Write as a busy person would, in 1 to 3 sentences. Never name the team or the priority.
- Make it take some thought: the obvious word may point to another team, or the tone may not match the priority.
- Write about something that no message in <existing> is about.`;

async function sampledRequests(count: number) {
  const requests = await listRequests({ limit: count });
  if (requests.length === 0) {
    note("There are no requests to sample, so these are only new messages");
  }
  return requests.map(({ title, details, team, priority }) => ({
    id: slug(title),
    message: details,
    team,
    priority,
    source: "trace",
  }));
}

async function triageCandidates(model: Model, count: number) {
  const sampled = await sampledRequests(count);
  const existing = [...(await readIntake()), ...sampled].map(
    ({ message }) => message,
  );
  const labels = REQUEST_PRIORITIES.flatMap((priority) =>
    REQUEST_TEAMS.map((team) => ({ team, priority })),
  );
  const written = [];
  // One at a time, so each message can differ from the ones before it.
  for (let i = 0; i < count; i++) {
    const label = labels[i % labels.length];
    const candidate = await write(model, TriageCandidate, TRIAGE_INSTRUCTIONS, {
      labels: label,
      existing,
    });
    existing.push(candidate.message);
    written.push({ ...candidate, ...label, source: "synthetic" });
  }
  return [...sampled, ...written];
}

const DOCUMENT_INSTRUCTIONS = `You write one realistic business document to test an extractor, and the record that a perfect extractor would return for it.

- <kind> says what to write. An email is plain text that starts with its From, To, Date and Subject lines. Any other kind is one complete HTML page with its own inline style, and no scripts, images or links.
- Keep it short: at most 120 words, or 4 lines for an invoice. Write only what the record needs, and one or two more facts.
- Invent the people and companies, and use .example for every domain. Date it in late 2026.
- Make it differ from the documents in <existing> in company, layout, currency or country, and wording. Make one or two fields take care to read, such as a date in another format, or an amount that isn't the total.
- The record holds only what the document states, and null for what it doesn't. Write each requirement and the payment terms as the fewest words that identify them, copied exactly from the document, such as "PostgreSQL". Check that every amount adds up.`;

// A right extraction can word these in many ways, so a label can't hold them.
const FREE_TEXT = ["summary", "actionItems", "requests", "responsibilities"];

async function documentCandidates(model: Model, count: number) {
  const labels = Object.values(await readLabels());
  const existing: unknown[] = labels.map(({ expected }) => expected);
  const files: Record<string, string> = {};
  const expected: Record<string, unknown> = {};
  for (let i = 0; i < count; i++) {
    const kind = KINDS[i % KINDS.length];
    const Candidate = z.object({
      id: CaseId,
      document: z.string(),
      record: schemas[kind] as z.ZodObject,
    });
    const { id, document, record } = await write(
      model,
      Candidate,
      DOCUMENT_INSTRUCTIONS,
      { kind, existing },
    );
    const label = Object.fromEntries(
      Object.entries(record).filter(([field]) => !FREE_TEXT.includes(field)),
    );
    existing.push(label);
    const file = `${kind}-${id}.${kind === "email" ? "txt" : "html"}`;
    files[file] = document;
    expected[file] = { kind, expected: label, source: "synthetic" };
  }
  return { ...files, "expected.json": toJson(expected) };
}

function toJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

// The files of a task's candidates, by name.
async function candidates(
  task: EvalTask,
  model: Model,
  count: number,
): Promise<Record<string, string>> {
  if (task === "extract") return documentCandidates(model, count);
  if (task === "triage") {
    return { "intake.json": toJson(await triageCandidates(model, count)) };
  }
  return { "golden.json": toJson(await chatCandidates(model, count)) };
}

function readArgs(argv: string[]) {
  const { values } = parseArgs({
    args: argv,
    options: { task: { type: "string" }, count: { type: "string" } },
  });
  const task = EVAL_TASK_NAMES.find((name) => name === values.task);
  if (!task) throw new Error(`--task must be ${EVAL_TASK_NAMES.join(" or ")}`);
  if (!/^[1-9]\d*$/.test(values.count ?? "")) {
    throw new Error("--count must be a whole number from 1");
  }
  return { task, count: Number(values.count) };
}

async function run(argv: string[], dir: string) {
  const { task, count } = readArgs(argv);
  const route = routesFor("generate")[0];
  const model = routeModel(route);
  note(`Writing ${task} candidates with ${route}`);
  const files = await withTrace({ tenant: "eval", name: "eval.generate" }, () =>
    candidates(task, model, count),
  );
  // Only now, so a failed run keeps the last candidates.
  const folder = join(dir, task);
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(folder, name), text);
  }
  note(`The candidates are in ${folder}`);
}

export async function main(
  argv = process.argv.slice(2),
  dir = CANDIDATES_DIR,
): Promise<void> {
  await run(argv, dir).catch((error: Error) => fail(error.message));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  void main().finally(closeDatabase);
}
