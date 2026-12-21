import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs, styleText } from "node:util";

import { z } from "zod";

import { closeDatabase } from "@/lib/db";
import {
  type Entry,
  investigate,
  type Investigation,
  REPORT_TOOL,
} from "@/lib/investigate";
import { languageModel } from "@/lib/models";
import { printable } from "@/lib/printable";
import {
  anthropic,
  claudeCli,
  DEFAULT_MAX_TOKENS,
  EFFORTS,
  openai,
  type Provider,
} from "@/lib/providers";
import { research } from "@/lib/research";
import { type ModelCost, Session } from "@/lib/session";
import { EMPLOYEE_PROMPT } from "@/lib/system-prompt";
import { withTrace } from "@/lib/tracing";
import { employeeTools } from "@/lib/tools";

const PROVIDERS: Provider[] = [claudeCli(), anthropic(), openai()];

const HELP = `Commands:
  /model                      list providers and models
  /model <provider> [model]   switch models, keeping the conversation
  /system [text]              show or replace the system prompt
  /research <question>        answer from policies and the web, with citations
  /investigate <question>     let agents research the documents and the web, and write a report
  /cost                       tokens and dollars so far
  /help                       this list
  /exit                       quit`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function findProvider(name: string): Provider | undefined {
  return PROVIDERS.find((provider) => provider.name === name);
}

function modelIds(provider: Provider): string {
  return provider.models.map((m) => m.id).join(", ");
}

// Rejects empty values, which Number() would turn into 0.
function numberFlag(error: string, valid: (n: number) => boolean) {
  return z
    .string()
    .trim()
    .min(1, error)
    .transform(Number)
    .pipe(z.number(error).refine(valid, error));
}

const Flags = z
  .object({
    provider: z.string().transform((name, ctx) => {
      const provider = findProvider(name);
      if (provider) return provider;
      ctx.addIssue({
        code: "custom",
        message: `--provider must be one of ${PROVIDERS.map((p) => p.name).join(", ")}`,
      });
      return z.NEVER;
    }),
    model: z.string().optional(),
    effort: z
      .enum(EFFORTS, `--effort must be one of ${EFFORTS.join(", ")}`)
      .optional(),
    temperature: numberFlag(
      "--temperature must be a number from 0 to 2",
      (n) => n >= 0 && n <= 2,
    ).optional(),
    "max-tokens": numberFlag(
      "--max-tokens must be a whole number above 0",
      (n) => Number.isInteger(n) && n > 0,
    ).optional(),
  })
  .superRefine(({ provider, model }, ctx) => {
    if (!model || provider.models.some((m) => m.id === model)) return;
    ctx.addIssue({
      code: "custom",
      message: `--model must be one of ${modelIds(provider)} for ${provider.name}`,
    });
  });

function readFlags(): z.infer<typeof Flags> {
  try {
    const { values } = parseArgs({
      options: {
        provider: { type: "string", default: "claude-cli" },
        model: { type: "string" },
        effort: { type: "string" },
        temperature: { type: "string" },
        "max-tokens": { type: "string" },
      },
    });
    const flags = Flags.safeParse(values);
    if (flags.success) return flags.data;
    return fail(flags.error.issues[0].message);
  } catch (error) {
    return fail((error as Error).message);
  }
}

const flags = readFlags();
const session = new Session(
  flags.provider,
  flags.model ?? flags.provider.models[0].id,
  EMPLOYEE_PROMPT,
  {
    effort: flags.effort,
    temperature: flags.temperature,
    tools: employeeTools(),
  },
);
applyMaxTokens();

// The Claude CLI has no token cap, so the default only goes to providers that need one.
function applyMaxTokens() {
  session.settings.maxTokens =
    flags["max-tokens"] ??
    (session.provider.name === "claude-cli" ? undefined : DEFAULT_MAX_TOKENS);
}

function listModels(): string {
  return PROVIDERS.map((p) => {
    const models = p.models.map((m) => {
      const current = p === session.provider && m.id === session.model;
      const price = m.price
        ? `$${m.price.input} in / $${m.price.output} out per million tokens`
        : "not billed per token";
      return `  ${current ? "*" : " "} ${m.id}  (${price})`;
    });
    return [p.name, ...models].join("\n");
  }).join("\n");
}

function switchModel(args: string[]): string {
  if (args.length === 0) return listModels();
  const next = findProvider(args[0]);
  if (!next) {
    return `No provider "${args[0]}". Choose one of ${PROVIDERS.map((p) => p.name).join(", ")}.`;
  }
  const model = args[1] ?? next.models[0].id;
  if (!next.models.some((m) => m.id === model)) {
    return `${next.name} has no model "${model}". Choose one of ${modelIds(next)}.`;
  }
  session.use(next, model);
  applyMaxTokens();
  return `Now using ${next.name}/${model}.`;
}

function dollars(usd: number): string {
  return `$${usd.toFixed(6)}`;
}

function costLine(line: ModelCost): string {
  const tokens = `${line.input_tokens} in, ${line.output_tokens} out`;
  if (line.unbilled_usd !== undefined) {
    return `${tokens}, ${dollars(line.unbilled_usd)} at API prices, not billed`;
  }
  if (line.usd !== undefined) return `${tokens}, ${dollars(line.usd)}`;
  return `${tokens}, unpriced`;
}

function report(): string {
  const cost = session.cost();
  if (cost.models.length === 0) return "No turns yet.";
  const lines = cost.models.map(
    (line) => `${line.provider}/${line.model}: ${costLine(line)}`,
  );
  const unbilled =
    cost.unbilled_usd > 0
      ? ` + ${dollars(cost.unbilled_usd)} at API prices, not billed`
      : "";
  lines.push(
    `Total: ${cost.input_tokens} in, ${cost.output_tokens} out, ${dollars(cost.usd)} billed${unbilled}`,
  );
  return lines.join("\n");
}

function system(text: string): string {
  if (!text) return session.system;
  session.system = text;
  return "System prompt replaced.";
}

function toolLine(name: string, input?: unknown): string {
  const shown = input === undefined ? "" : ` ${JSON.stringify(input)}`;
  return styleText("dim", `↳ ${printable(name + shown)}`);
}

async function ask(text: string) {
  let lineStart = true;
  let afterTool = false;
  const write = (text: string) => {
    if (!text) return;
    stdout.write(text);
    lineStart = text.endsWith("\n");
  };
  try {
    await session.send(text, {
      // The tool line already breaks the text, so the round's paragraph break would add blank lines.
      text: (delta) => {
        if (afterTool && delta === "\n\n") return;
        afterTool = false;
        write(printable(delta));
      },
      tool: ({ name, input }) => {
        if (!lineStart) write("\n");
        write(toolLine(name, input) + "\n");
        afterTool = true;
      },
    });
    write("\n");
  } catch (error) {
    write("\n");
    console.error(`Error: ${printable((error as Error).message)}`);
  }
}

// Keeps the exchange only when the whole chain succeeds.
async function runResearch(question: string) {
  if (!question) {
    console.log("Usage: /research <question>");
    return;
  }
  try {
    const { provider } = session;
    const { history } = await research(question, provider, {
      step: (message) =>
        console.log(styleText("dim", `↳ ${printable(message)}`)),
      text: (delta) => stdout.write(printable(delta)),
      spend: (model, usage, ms) => session.record(model, usage, provider, ms),
      fail: (model, error, ms) => session.fail(model, error, ms),
    });
    stdout.write("\n");
    session.remember(question, history);
  } catch (error) {
    stdout.write("\n");
    console.error(`Error: ${printable((error as Error).message)}`);
  }
}

const MARKS = { thought: "·", tool: "⚙", done: "✓" };

function stepText(entry: Entry): string {
  if (entry.kind === "thought") return entry.text;
  if (entry.kind === "done") {
    return `${entry.outcome}, ${entry.steps} steps, ${dollars(entry.dollars)}`;
  }
  // The report is printed in full after the log.
  const input = entry.name === REPORT_TOOL ? "" : JSON.stringify(entry.input);
  const error = entry.failed ? `✗ ${entry.result}` : "";
  return `${entry.name} ${input} ${error}`;
}

function printEntry(entry: Entry) {
  const clock = entry.at.toLocaleTimeString("en-GB");
  const text = printable(stepText(entry)).replace(/\s+/g, " ").trim();
  const line = `${clock} ${entry.agent.padEnd(9)} ${MARKS[entry.kind]} ${text}`;
  const failed = entry.kind === "tool" && entry.failed;
  console.log(styleText(failed ? "red" : "dim", line));
}

function costLines({ cost, total }: Investigation): string {
  const agents = Object.entries(cost).map(
    ([agent, usd]) => `${agent} ${dollars(usd)}`,
  );
  return `Cost: ${agents.join(", ")}, total ${dollars(total)}`;
}

// Keeps stopped runs too, so the person can ask about the findings.
async function runInvestigate(question: string) {
  if (!question) {
    console.log("Usage: /investigate <question>");
    return;
  }
  const { provider } = session;
  if (provider.name === "claude-cli") {
    console.log(
      "/investigate needs a model that can call tools, and claude-cli can't yet. Switch with /model anthropic or /model openai.",
    );
    return;
  }
  try {
    const [small, large] = provider.models.map(({ id }) => id);
    const run = await investigate(
      question,
      {
        analyst: languageModel(provider.name, large),
        specialist: languageModel(provider.name, small),
      },
      { on: { log: printEntry } },
    );
    session.count(large, run.usage.analyst, provider);
    session.count(small, run.usage.knowledge, provider);
    session.count(small, run.usage.web, provider);
    session.remember(question, run.history);
    console.log(`\n${printable(run.report)}\n`);
    if (run.error) console.log(`Error: ${printable(run.error)}\n`);
    console.log(costLines(run));
  } catch (error) {
    console.error(`Error: ${printable((error as Error).message)}`);
  }
}

// Charges a command's model calls to the terminal, as /cost does.
async function terminal(name: string, run: () => Promise<void>) {
  await withTrace({ tenant: "terminal", name }, run);
  await session.flush();
}

// Runs one line; returns false to quit.
async function handle(line: string): Promise<boolean> {
  if (!line.startsWith("/")) {
    await terminal("terminal.chat", () => ask(line));
    return true;
  }
  const [command, ...args] = line.split(/\s+/);
  switch (command) {
    case "/exit":
      return false;
    case "/model":
      console.log(switchModel(args));
      return true;
    case "/system":
      console.log(system(line.slice(command.length).trim()));
      return true;
    case "/research":
      await terminal("terminal.research", () =>
        runResearch(line.slice(command.length).trim()),
      );
      return true;
    case "/investigate":
      await terminal("terminal.investigate", () =>
        runInvestigate(line.slice(command.length).trim()),
      );
      return true;
    case "/cost":
      console.log(report());
      return true;
    case "/help":
      console.log(HELP);
      return true;
    default:
      console.log(`Unknown command ${command}. Type /help for the list.`);
      return true;
  }
}

// Only a person at a terminal needs the prompt; piped output stays clean.
function prompt() {
  if (stdin.isTTY) stdout.write("> ");
}

// Each reply finishes before the next line is read, so answers keep their order.
async function main() {
  const rl = createInterface({ input: stdin, output: stdout });
  // The first Ctrl-C stops reading after the current reply; the second quits at once.
  let stopping = false;
  rl.on("SIGINT", () => {
    if (stopping) process.exit(130);
    stopping = true;
    console.error(
      "\nStopping after this reply. Press Ctrl-C again to quit now.",
    );
    rl.close();
  });
  if (stdin.isTTY) {
    console.log(
      `WorkBot on ${session.provider.name}/${session.model}. Type /help for commands.`,
    );
  }
  prompt();
  for await (const raw of rl) {
    const line = raw.trim();
    if (line && !(await handle(line))) break;
    prompt();
  }
  rl.close();
  // An open Postgres connection keeps the process alive.
  await closeDatabase();
}

main();
