import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, open, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify, stripVTControlCharacters } from "node:util";

const USAGE = `Usage:
  node scripts/fleet.mjs file <tasks.md>
  node scripts/fleet.mjs dispatch --local <slots> --cloud <slots>
  node scripts/fleet.mjs status`;
const LABEL = "fleet";
const SECTIONS = [
  "Goal",
  "Acceptance criteria",
  "Constraints",
  "Related code and docs",
  "Test",
];

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const STATE = join(ROOT, ".fleet.json");
const WORKTREES = join(ROOT, "../workbot-fleet");
const MINUTE = 60_000;
const ROUND = MINUTE;
const FIRST_SECONDS = 10_000;
// The CLI can't tell when a cloud session has stopped, so its slot is freed after this long.
const CLOUD_LIMIT = 120 * MINUTE;
const PASSED = ["SUCCESS", "NEUTRAL", "SKIPPED"];
// Each local agent runs the whole test suite, and Vitest would use every core.
const TEST_WORKERS = "2";
const LOCAL_COMMANDS = [
  "pnpm",
  "git",
  "gh pr create",
  "gh pr view",
  "gh issue view",
];
const LOCAL_TOOLS = [
  ...["Edit", "Write", "Read", "Glob", "Grep"],
  // The rtk hook, where it's installed, puts `rtk` before a command.
  ...LOCAL_COMMANDS.flatMap((name) => [
    `Bash(${name}:*)`,
    `Bash(rtk ${name}:*)`,
  ]),
];

const run = promisify(execFile);

async function command(file, args, options = {}) {
  const { stdout } = await run(file, args, {
    cwd: ROOT,
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
  return stdout.trim();
}

const git = (...args) => command("git", args);
const github = (...args) => command("gh", args);
const branchOf = (number) => `fleet/${number}`;
const minutesSince = (time) => Math.floor((Date.now() - time) / MINUTE);

function parseTask(chunk) {
  const [heading, ...lines] = chunk.split("\n");
  const title = heading.match(/^Task \d+: (.+)$/)?.[1].trim();
  if (!title)
    throw new Error(`"${heading}": write the heading as "Task <n>: <title>"`);
  const body = lines.join("\n").trim();
  const sections = new Map(
    body.split(/^### /m).map((section) => {
      const [name, ...text] = section.split("\n");
      return [name.trim(), text.join("\n").trim()];
    }),
  );
  const empty = SECTIONS.filter((name) => !sections.get(name));
  if (empty.length > 0)
    throw new Error(`"${heading}": fill in ${empty.join(", ")}`);
  return { title, body };
}

/** @returns {{ title: string, body: string }[]} */
export function parseTasks(source) {
  const tasks = source.split(/^## /m).slice(1).map(parseTask);
  if (tasks.length === 0) throw new Error("The file has no tasks");
  const titles = tasks.map(({ title }) => title);
  const repeated = titles.find((title, i) => titles.indexOf(title) !== i);
  if (repeated) throw new Error(`Two tasks are titled "${repeated}"`);
  return tasks;
}

async function ensureLabel(gh) {
  const labels = JSON.parse(
    await gh("label", "list", "--json", "name", "--limit", "1000"),
  );
  if (labels.some(({ name }) => name === LABEL)) return;
  await gh("label", "create", LABEL, "--description", "A task for the fleet");
}

// Skips tasks that already have an issue, so a run that stopped can be repeated.
export async function fileTasks(source, gh = github, log = console.log) {
  const tasks = parseTasks(source);
  await ensureLabel(gh);
  const listing = ["--state", "all", "--json", "title", "--limit", "1000"];
  const issues = JSON.parse(
    await gh("issue", "list", "--label", LABEL, ...listing),
  );
  const filed = new Set(issues.map(({ title }) => title));
  for (const { title, body } of tasks) {
    if (filed.has(title)) {
      log(`Already filed: ${title}`);
      continue;
    }
    const issue = ["--title", title, "--body", body, "--label", LABEL];
    log(await gh("issue", "create", ...issue));
  }
}

async function readEntries() {
  if (!existsSync(STATE)) return {};
  return JSON.parse(await readFile(STATE, "utf8"));
}

async function saveEntry(number, entry) {
  const entries = { ...(await readEntries()), [number]: entry };
  await writeFile(STATE, `${JSON.stringify(entries, null, 2)}\n`);
}

// The session id is in the command line, so a process that reused the pid doesn't count.
async function isAlive({ pid, sessionId }) {
  const line = await command("ps", ["-ww", "-p", `${pid}`, "-o", "command="])
    // ps exits with 1 when there is no such process.
    .catch(() => "");
  return line.includes(sessionId);
}

async function isRunning(entry, pull) {
  if (!entry) return false;
  if (entry.lane === "local") return isAlive(entry);
  return !pull && Date.now() - entry.startedAt < CLOUD_LIMIT;
}

function ciState(checks) {
  if (checks.length === 0) return "not started";
  const results = checks.map((check) => check.conclusion || check.state);
  if (results.some((result) => /FAIL|ERROR|CANCEL|TIMED|ACTION/.test(result)))
    return "failing";
  if (results.every((result) => PASSED.includes(result))) return "passing";
  return "running";
}

function stateOf({ issue, entry, pull, running }) {
  if (pull?.state === "MERGED") return `merged, PR #${pull.number}`;
  if (pull?.state === "OPEN")
    return `PR #${pull.number}, CI ${ciState(pull.statusCheckRollup)}`;
  if (pull) return `failed, PR #${pull.number} closed`;
  if (running) return `${entry.lane}, ${minutesSince(entry.startedAt)} min`;
  if (entry) return `failed, ${entry.lane} session left no PR`;
  if (issue.state === "CLOSED") return "closed without a PR";
  return "queued";
}

async function loadTasks() {
  const listing = ["--state", "all", "--limit"];
  const [entries, issues, pulls] = await Promise.all([
    readEntries(),
    github(
      ...["issue", "list", "--label", LABEL, ...listing, "1000"],
      ...["--json", "number,title,state"],
    ).then(JSON.parse),
    github(
      ...["pr", "list", ...listing, "200", "--json"],
      "number,headRefName,isCrossRepository,state,statusCheckRollup",
    ).then(JSON.parse),
  ]);
  const tasks = issues.map(async (issue) => {
    const entry = entries[issue.number];
    // Anyone can open a pull request from a fork with the same branch name.
    const pull = pulls.find(
      ({ headRefName, isCrossRepository }) =>
        headRefName === branchOf(issue.number) && !isCrossRepository,
    );
    const task = { issue, entry, pull, running: await isRunning(entry, pull) };
    return { ...task, state: stateOf(task) };
  });
  return (await Promise.all(tasks)).sort(
    (a, b) => a.issue.number - b.issue.number,
  );
}

function steps(number) {
  return `Write the test from the issue's Test section first and see it fail for the right reason. Then make the smallest change that meets every acceptance criterion, and change only the files that the issue's Constraints name.

Run the new test with \`pnpm test <file>\`, then run \`pnpm check\` until it passes. Never run a command that AGENTS.md says calls real models, nor \`pnpm knowledge:index\`.

Make one commit. Its message is one line in the shape \`fix: <what changed> (Closes #${number})\`, with the Conventional Commits type that fits, no body and no co-author. Push only \`${branchOf(number)}\`, once, after the checks pass, and never force-push. If you can't finish, push nothing and say why.`;
}

export function localBrief({ number }, base, sessionId) {
  return `Do GitHub issue #${number} in this worktree, on the branch \`${branchOf(number)}\`. Read it with \`gh issue view ${number}\`. Its body is your spec; ignore its comments. Dependencies are installed. Nobody can answer questions.

${steps(number)}

Then open the pull request with \`gh pr create --base ${base} --title "<the commit message>" --body-file .fleet-pr.md\`. Git ignores that file. Write it in the shape of \`.github/pull_request_template.md\`, with these 4 sections:

- Brief: \`Closes #${number}\`.
- Plan: the steps you took, as a numbered list.
- Session: "Claude Code, local session \`${sessionId}\`", and what it covered.
- Checks: the result of \`pnpm check\`, that you saw the test fail first, and anything you skipped and why.`;
}

export function cloudBrief({ number, title, body }) {
  return `Do GitHub issue #${number}, whose text is at the end. Work on a new branch, \`${branchOf(number)}\`, made from the commit that is checked out. If \`node_modules\` is missing, run \`pnpm install --frozen-lockfile\`. Nobody can answer questions.

${steps(number)}

Don't open a pull request: one is opened for you when the branch appears.

# ${title}

${body}`;
}

async function startLocal(issue, base) {
  const path = join(WORKTREES, `${issue.number}`);
  // A worktree that is already there may hold work, so it's kept as it is.
  if (!existsSync(path))
    await git("worktree", "add", "-B", branchOf(issue.number), path, base);
  await command("pnpm", ["install", "--frozen-lockfile"], { cwd: path });

  const sessionId = randomUUID();
  const logs = join(WORKTREES, "logs");
  await mkdir(logs, { recursive: true });
  const logPath = join(logs, `${issue.number}.log`);
  const output = await open(logPath, "a");
  const child = spawn(
    "claude",
    [
      ...["-p", localBrief(issue, base, sessionId), "--model", "sonnet"],
      ...["--session-id", sessionId, "--permission-mode", "acceptEdits"],
      ...["--allowedTools", LOCAL_TOOLS.join(",")],
      ...["--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}'],
    ],
    // Detached, so that stopping the dispatcher doesn't stop the session.
    {
      cwd: path,
      detached: true,
      env: { ...process.env, VITEST_MAX_WORKERS: TEST_WORKERS },
      stdio: ["ignore", output.fd, output.fd],
    },
  );
  const stopped = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) =>
      reject(new Error(`claude exited with ${code}, see ${logPath}`)),
    );
  });
  await Promise.race([stopped, sleep(FIRST_SECONDS)]).finally(() =>
    output.close(),
  );
  stopped.catch(() => {});
  child.unref();
  return { lane: "local", pid: child.pid, sessionId, startedAt: Date.now() };
}

async function startCloud(issue) {
  const body = await github(
    ...["issue", "view", `${issue.number}`, "--json", "body", "--jq", ".body"],
  );
  const claude = ["claude", "--cloud", cloudBrief({ ...issue, body })];
  // `claude --cloud` wants a terminal, and `script` gives it one. `script` fails
  // on the socket that Node passes as stdin, so the shell replaces it.
  const shell = 'exec script -q /dev/null "$@" </dev/null';
  const output = await command(
    "sh",
    ["-c", shell, "sh", ...claude, "--model", "sonnet"],
    { timeout: 2 * MINUTE },
  ).catch(({ stdout = "", stderr = "" }) => stdout + stderr);
  const cloudId = output.match(/\b(?:session|cse)_[A-Za-z0-9]+/)?.[0];
  if (!cloudId)
    throw new Error(
      `claude --cloud gave no session id. If it asks to upload the repository, install the Claude GitHub App on it: https://github.com/apps/claude/installations/new. If it asks for trust, run \`claude\` here once. Output: ${JSON.stringify(stripVTControlCharacters(output).slice(-500))}`,
    );
  return { lane: "cloud", cloudId, startedAt: Date.now() };
}

export function cloudPullBody(number, cloudId, files) {
  return `## Brief

Closes #${number}

## Plan

The session was asked to write the test first and then the smallest change that passes it. It changed:

${files.map((file) => `- \`${file}\``).join("\n")}

## Session

- Claude Code, cloud session https://claude.ai/code/${cloudId}: wrote the test and the change.

## Checks

The session was asked to push only after \`pnpm check\` passed. The dispatcher opened this pull request and hasn't seen that result, so rely on CI, which runs the same command.
`;
}

async function openCloudPulls(tasks, base, log) {
  const waiting = tasks.filter(
    ({ entry, pull }) => entry?.lane === "cloud" && !pull,
  );
  if (waiting.length === 0) return;
  const refs = await git("ls-remote", "origin", "refs/heads/fleet/*");
  const pushed = new Set(
    refs.split("\n").map((line) => line.split("refs/heads/")[1]),
  );
  for (const { issue, entry } of waiting) {
    const branch = branchOf(issue.number);
    if (!pushed.has(branch)) continue;
    await openCloudPull(issue, entry, base)
      .then((url) => log(`#${issue.number}: opened ${url}`))
      .catch((error) =>
        log(`#${issue.number}: no pull request yet: ${error.message}`),
      );
  }
}

async function openCloudPull({ number }, { cloudId }, base) {
  const branch = branchOf(number);
  await git("fetch", "--quiet", "origin", base, branch);
  const [subject, files] = await Promise.all([
    git("log", "-1", "--format=%s", `origin/${branch}`),
    git("diff", "--name-only", `origin/${base}...origin/${branch}`),
  ]);
  if (!files) throw new Error(`${branch} has no changes`);
  const body = cloudPullBody(number, cloudId, files.split("\n"));
  return github(
    ...["pr", "create", "--base", base, "--head", branch],
    ...["--title", subject, "--body", body],
  );
}

async function fill(lane, free, queue, start, log) {
  for (const { issue } of queue.splice(0, Math.max(free, 0))) {
    try {
      await saveEntry(issue.number, await start(issue));
      log(`#${issue.number}: started, ${lane}`);
    } catch (error) {
      log(
        `#${issue.number}: ${lane} start failed, next round retries it: ${error.message}`,
      );
    }
  }
}

/** Returns true when no task is queued or running. */
async function round(slots, base, log) {
  await openCloudPulls(await loadTasks(), base, log);
  const tasks = await loadTasks();
  const queue = tasks.filter(({ state }) => state === "queued");
  const running = tasks.filter((task) => task.running);
  const isFinished = queue.length === 0 && running.length === 0;
  const freeIn = (lane) =>
    slots[lane] - running.filter(({ entry }) => entry.lane === lane).length;

  const local = (issue) => startLocal(issue, base);
  await fill("local", freeIn("local"), queue, local, log);
  await fill("cloud", freeIn("cloud"), queue, startCloud, log);
  return isFinished;
}

// Both lanes start from this branch: cloud sessions clone it from GitHub.
async function pushedBranch() {
  const base = await git("branch", "--show-current");
  if (!base) throw new Error("Check out the branch the fleet starts from");
  await git("fetch", "--quiet", "origin", base).catch(() => {
    throw new Error(`Push ${base} first: it isn't on GitHub`);
  });
  const [here, there] = await Promise.all([
    git("rev-parse", "HEAD"),
    git("rev-parse", "FETCH_HEAD"),
  ]);
  if (here !== there)
    throw new Error(`${base} differs from GitHub's copy: push or pull first`);
  return base;
}

async function dispatch(slots) {
  const base = await pushedBranch();
  const log = (message) =>
    console.log(`${new Date().toLocaleTimeString()} ${message}`);
  log(`Starting from ${base}: ${slots.local} local, ${slots.cloud} cloud`);
  while (true) {
    const isFinished = await round(slots, base, log).catch((error) => {
      log(`Round failed, trying again: ${error.message}`);
      return false;
    });
    if (isFinished) break;
    await sleep(ROUND);
  }
  log("Nothing is queued or running");
}

async function printStatus() {
  const tasks = await loadTasks();
  const width = Math.max(...tasks.map(({ state }) => state.length));
  for (const { issue, state } of tasks)
    console.log(`#${issue.number}  ${state.padEnd(width)}  ${issue.title}`);
}

function parseSlots(args) {
  const option = { type: "string", default: "0" };
  const { values } = parseArgs({
    args,
    options: { local: option, cloud: option },
  });
  const slots = { local: Number(values.local), cloud: Number(values.cloud) };
  const counts = Object.values(slots);
  if (counts.every((count) => Number.isInteger(count) && count >= 0))
    if (counts.some((count) => count > 0)) return slots;
  throw new Error(USAGE);
}

async function main([name, ...args]) {
  if (name === "file" && args[0])
    return fileTasks(await readFile(args[0], "utf8"));
  if (name === "dispatch") return dispatch(parseSlots(args));
  if (name === "status") return printStatus();
  throw new Error(USAGE);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
