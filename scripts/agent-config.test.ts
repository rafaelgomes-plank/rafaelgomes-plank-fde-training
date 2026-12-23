import { readFile, readdir } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  CODEX_SKILLS,
  OPENCODE_COMMANDS,
  skillCopies,
} from "./sync-commands.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const IGNORED_DIRS = new Set([
  ".git",
  ".next",
  ".data",
  ".vercel",
  "node_modules",
  "out",
  "build",
  "dist",
  "coverage",
]);

type TomlTable = Record<string, unknown>;
type Server =
  { type: "remote"; url: string } | { type: "local"; command: string[] };
type Servers = Record<string, Server>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`${label} must be an object`);
  return value;
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`${label} must be a string`);
  return value;
}

function stringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  return value.map((item) => requireString(item, label));
}

function toRepoPath(path: string): string {
  return relative(ROOT, path).split(sep).join("/");
}

async function findFiles(dir: string, name: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const matches: string[] = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      matches.push(...(await findFiles(path, name)));
      continue;
    }
    if (entry.isFile() && entry.name === name) matches.push(path);
  }
  return matches;
}

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return listFiles(path);
      if (entry.isFile()) return [path];
      return [];
    }),
  );
  return files.flat();
}

function stripJsonComments(text: string): string {
  let result = "";
  let inString = false;
  let escaped = false;
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    const next = text[index + 1];
    if (inString) {
      result += char;
      if (escaped) {
        escaped = false;
        index += 1;
        continue;
      }
      if (char === "\\") {
        escaped = true;
        index += 1;
        continue;
      }
      if (char === '"') inString = false;
      index += 1;
      continue;
    }
    if (char === '"') {
      inString = true;
      result += char;
      index += 1;
      continue;
    }
    if (char === "/" && next === "/") {
      index += 2;
      while (index < text.length && text[index] !== "\n") index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      index += 2;
      while (
        index < text.length &&
        !(text[index] === "*" && text[index + 1] === "/")
      )
        index += 1;
      index += 2;
      continue;
    }
    result += char;
    index += 1;
  }
  return result;
}

function stripTrailingCommas(text: string): string {
  let result = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      result += char;
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === "\\") {
        escaped = true;
        continue;
      }
      if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      result += char;
      continue;
    }
    if (char === ",") {
      let next = index + 1;
      while (next < text.length && /\s/.test(text[next])) next += 1;
      if (text[next] === "}" || text[next] === "]") continue;
    }
    result += char;
  }
  return result;
}

function parseJsonc(text: string, label: string): unknown {
  try {
    return JSON.parse(stripTrailingCommas(stripJsonComments(text)));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${label}: invalid JSON: ${message}`);
  }
}

function stripTomlComment(line: string): string {
  let quote: '"' | "'" | null = null;
  let escaped = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote === '"' && char === "\\") {
      escaped = true;
      continue;
    }
    if (quote !== null) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === "#") return line.slice(0, index);
  }
  return line;
}

function splitTomlKey(text: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (quote === '"' && char === "\\") {
      escaped = true;
      continue;
    }
    if (quote !== null) {
      if (char === quote) {
        quote = null;
        continue;
      }
      current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === ".") {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts.filter(Boolean);
}

function findTopLevelEquals(text: string): number {
  let quote: '"' | "'" | null = null;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote === '"' && char === "\\") {
      escaped = true;
      continue;
    }
    if (quote !== null) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === "=") return index;
  }
  return -1;
}

function tomlValueComplete(statement: string): boolean {
  const equals = findTopLevelEquals(statement);
  if (equals < 0) return false;
  let depth = 0;
  let quote: '"' | "'" | null = null;
  let escaped = false;
  let seen = false;
  for (let index = equals + 1; index < statement.length; index += 1) {
    const char = statement[index];
    if (escaped) {
      escaped = false;
      seen = true;
      continue;
    }
    if (quote === '"' && char === "\\") {
      escaped = true;
      continue;
    }
    if (quote !== null) {
      if (char === quote) quote = null;
      seen = true;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      seen = true;
      continue;
    }
    if (char === "[" || char === "{") {
      depth += 1;
      seen = true;
      continue;
    }
    if (char === "]" || char === "}") {
      depth -= 1;
      continue;
    }
    if (!/\s/.test(char)) seen = true;
  }
  return seen && quote === null && depth <= 0;
}

function parseTomlValue(text: string): unknown {
  let index = 0;

  function skipWhitespace(): void {
    while (index < text.length && /\s/.test(text[index])) index += 1;
  }

  function readEscape(): string {
    const char = text[index];
    index += 1;
    if (char === "n") return "\n";
    if (char === "t") return "\t";
    if (char === "r") return "\r";
    if (char === "b") return "\b";
    if (char === "f") return "\f";
    if (char === "u" || char === "U") {
      const length = char === "u" ? 4 : 8;
      const hex = text.slice(index, index + length);
      index += length;
      return String.fromCodePoint(parseInt(hex, 16));
    }
    return char;
  }

  function parseString(quote: '"' | "'"): string {
    index += 1;
    let result = "";
    while (index < text.length) {
      const char = text[index];
      index += 1;
      if (char === quote) return result;
      if (quote === "'") {
        result += char;
        continue;
      }
      if (char !== "\\") {
        result += char;
        continue;
      }
      result += readEscape();
    }
    throw new Error("unterminated string");
  }

  function parseArray(): unknown[] {
    index += 1;
    const values: unknown[] = [];
    skipWhitespace();
    if (text[index] === "]") {
      index += 1;
      return values;
    }
    while (index < text.length) {
      values.push(parseValue());
      skipWhitespace();
      if (text[index] === ",") {
        index += 1;
        skipWhitespace();
        if (text[index] === "]") {
          index += 1;
          return values;
        }
        continue;
      }
      if (text[index] === "]") {
        index += 1;
        return values;
      }
      throw new Error(`expected "," or "]" at ${index}`);
    }
    throw new Error("unterminated array");
  }

  function parseInlineTable(): TomlTable {
    index += 1;
    const table: TomlTable = {};
    skipWhitespace();
    if (text[index] === "}") {
      index += 1;
      return table;
    }
    while (index < text.length) {
      const start = index;
      while (index < text.length && text[index] !== "=") index += 1;
      if (text[index] !== "=") throw new Error(`expected "=" at ${index}`);
      const key = splitTomlKey(text.slice(start, index).trim());
      index += 1;
      assignPath(table, key, parseValue());
      skipWhitespace();
      if (text[index] === ",") {
        index += 1;
        skipWhitespace();
        continue;
      }
      if (text[index] === "}") {
        index += 1;
        return table;
      }
      throw new Error(`expected "," or "}" at ${index}`);
    }
    throw new Error("unterminated inline table");
  }

  function parseValue(): unknown {
    skipWhitespace();
    const char = text[index];
    if (char === '"') return parseString('"');
    if (char === "'") return parseString("'");
    if (char === "[") return parseArray();
    if (char === "{") return parseInlineTable();
    const start = index;
    while (index < text.length && !/[,\]\}\s]/.test(text[index])) index += 1;
    const raw = text.slice(start, index);
    if (!raw) throw new Error("missing value");
    if (raw === "true") return true;
    if (raw === "false") return false;
    const number = Number(raw);
    if (!Number.isNaN(number)) return number;
    return raw;
  }

  const value = parseValue();
  skipWhitespace();
  if (index !== text.length) {
    throw new Error(`unexpected text at ${index}: ${text.slice(index)}`);
  }
  return value;
}

function assignPath(table: TomlTable, path: string[], value: unknown): void {
  if (path.length === 0) throw new Error("empty key");
  let current = table;
  for (const key of path.slice(0, -1)) {
    const next = current[key];
    if (isRecord(next)) {
      current = next;
      continue;
    }
    const created: TomlTable = {};
    current[key] = created;
    current = created;
  }
  current[path[path.length - 1]] = value;
}

function tableAt(root: TomlTable, path: string[]): TomlTable {
  let current = root;
  for (const key of path) {
    const next = current[key];
    if (isRecord(next)) {
      current = next;
      continue;
    }
    const created: TomlTable = {};
    current[key] = created;
    current = created;
  }
  return current;
}

function parseToml(text: string, label: string): TomlTable {
  const root: TomlTable = {};
  let current = root;
  const lines = text.split(/\r?\n/);
  let index = 0;
  while (index < lines.length) {
    const line = stripTomlComment(lines[index]).trim();
    index += 1;
    if (!line) continue;
    if (line.startsWith("[[")) {
      throw new Error(`${label}: arrays of tables are not supported`);
    }
    if (line.startsWith("[")) {
      const end = line.lastIndexOf("]");
      if (end <= 1) throw new Error(`${label}: invalid table: ${line}`);
      current = tableAt(root, splitTomlKey(line.slice(1, end).trim()));
      continue;
    }
    let statement = line;
    while (!tomlValueComplete(statement)) {
      if (index >= lines.length) {
        throw new Error(`${label}: incomplete value: ${statement}`);
      }
      statement =
        `${statement} ${stripTomlComment(lines[index]).trim()}`.trim();
      index += 1;
    }
    const equals = findTopLevelEquals(statement);
    if (equals < 0) throw new Error(`${label}: invalid line: ${statement}`);
    const key = splitTomlKey(statement.slice(0, equals).trim());
    const value = parseTomlValue(statement.slice(equals + 1).trim());
    assignPath(current, key, value);
  }
  return root;
}

function localCommand(
  command: unknown,
  args: unknown,
  label: string,
): string[] {
  const rest = args === undefined ? [] : stringArray(args, `${label}.args`);
  if (Array.isArray(command)) {
    return [...stringArray(command, `${label}.command`), ...rest];
  }
  return [requireString(command, `${label}.command`), ...rest];
}

function normalizeServer(name: string, entry: unknown, label: string): Server {
  const server = requireRecord(entry, `${label}.${name}`);
  if (typeof server.url === "string") {
    return { type: "remote", url: server.url };
  }
  if (server.command !== undefined) {
    return {
      type: "local",
      command: localCommand(server.command, server.args, `${label}.${name}`),
    };
  }
  throw new Error(`${label}.${name}: server has neither url nor command`);
}

function normalizeServers(raw: unknown, label: string): Servers {
  const entries = requireRecord(raw, label);
  return Object.fromEntries(
    Object.entries(entries).map(([name, entry]) => [
      name,
      normalizeServer(name, entry, label),
    ]),
  );
}

function claudeServers(config: unknown): Servers {
  const root = requireRecord(config, ".mcp.json");
  return normalizeServers(root.mcpServers, ".mcp.json mcpServers");
}

function opencodeServers(config: unknown): Servers {
  const root = requireRecord(config, "opencode.jsonc");
  const mcp = requireRecord(root.mcp, "opencode.jsonc mcp");
  return normalizeServers(mcp.servers, "opencode.jsonc mcp.servers");
}

function codexServers(config: unknown): Servers {
  const root = requireRecord(config, ".codex/config.toml");
  return normalizeServers(root.mcp_servers, ".codex/config.toml mcp_servers");
}

async function readOpencodeConfig(): Promise<Record<string, unknown>> {
  const text = await readFile(join(ROOT, "opencode.jsonc"), "utf8");
  return requireRecord(parseJsonc(text, "opencode.jsonc"), "opencode.jsonc");
}

describe("agent configurations", () => {
  it("names the same MCP servers with the same settings in all 3 configs", async () => {
    const [claudeText, codexText, opencodeText] = await Promise.all([
      readFile(join(ROOT, ".mcp.json"), "utf8"),
      readFile(join(ROOT, ".codex/config.toml"), "utf8"),
      readFile(join(ROOT, "opencode.jsonc"), "utf8"),
    ]);
    const claude = claudeServers(JSON.parse(claudeText));
    const codex = codexServers(parseToml(codexText, ".codex/config.toml"));
    const opencode = opencodeServers(
      parseJsonc(opencodeText, "opencode.jsonc"),
    );

    expect(codex).toEqual(claude);
    expect(opencode).toEqual(claude);
  });

  it("lists every nested AGENTS.md in OpenCode's instructions", async () => {
    const files = (await findFiles(ROOT, "AGENTS.md"))
      .map(toRepoPath)
      .filter((path) => path !== "AGENTS.md")
      .sort();
    const config = await readOpencodeConfig();
    const instructions = stringArray(
      config.instructions,
      "opencode.jsonc instructions",
    );

    for (const file of files) {
      expect(
        instructions,
        `${file} is missing from opencode.jsonc instructions`,
      ).toContain(file);
    }
  });

  it("has a CLAUDE.md that only imports AGENTS.md beside every AGENTS.md", async () => {
    const files = await findFiles(ROOT, "AGENTS.md");

    for (const file of files) {
      const claude = join(dirname(file), "CLAUDE.md");
      const text = await readFile(claude, "utf8").catch(() => null);
      expect(
        text?.trim(),
        `${toRepoPath(claude)} must exist and hold only @AGENTS.md`,
      ).toBe("@AGENTS.md");
    }
  });

  it("keeps every skill copy in sync with .claude/skills", async () => {
    const copies = await skillCopies(ROOT);
    const expected = new Map(copies.map((copy) => [copy.path, copy.text]));
    const actualPaths = [
      ...(await listFiles(join(ROOT, CODEX_SKILLS))),
      ...(await listFiles(join(ROOT, OPENCODE_COMMANDS))),
    ]
      .map(toRepoPath)
      .sort();

    expect(actualPaths).toEqual([...expected.keys()].sort());
    for (const { path, text } of copies) {
      const actual = await readFile(join(ROOT, path), "utf8").catch(() => null);
      expect(actual, `${path} is out of date; run pnpm sync:commands`).toBe(
        text,
      );
    }
  });
});
