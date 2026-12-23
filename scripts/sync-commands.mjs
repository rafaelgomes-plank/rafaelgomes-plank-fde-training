import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import matter from "gray-matter";
import { format } from "prettier";

const SKILLS = ".claude/skills";
export const CODEX_SKILLS = ".agents/skills";
export const OPENCODE_COMMANDS = ".opencode/commands";

function parseSkill(path, source) {
  try {
    // Empty options turn off gray-matter's cache, which hides a repeated error.
    return matter(source, {});
  } catch (error) {
    throw new Error(`${path}: invalid front matter: ${error.message}`);
  }
}

function descriptionOf(path, data) {
  if (typeof data.description === "string" && data.description.trim())
    return data.description;
  throw new Error(`${path}: the front matter has no description`);
}

async function copiesOf(root, skill) {
  const path = `${SKILLS}/${skill}/SKILL.md`;
  const source = await readFile(join(root, path), "utf8");
  const { data, content } = parseSkill(path, source);
  const description = JSON.stringify(descriptionOf(path, data));
  const command = `---\ndescription: ${description}\n---\n\n${content.trim()}\n`;
  return [
    { path: `${CODEX_SKILLS}/${skill}/SKILL.md`, text: source },
    {
      path: `${OPENCODE_COMMANDS}/${skill}.md`,
      text: await format(command, { parser: "markdown" }),
    },
  ];
}

// Every copy as it should be on disk, without writing any.
export async function skillCopies(root) {
  const entries = await readdir(join(root, SKILLS), { withFileTypes: true });
  const skills = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  return (
    await Promise.all(skills.map((skill) => copiesOf(root, skill)))
  ).flat();
}

async function sync(root) {
  const copies = await skillCopies(root);
  for (const folder of [CODEX_SKILLS, OPENCODE_COMMANDS])
    await rm(join(root, folder), { recursive: true, force: true });
  for (const { path, text } of copies) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), text);
  }
  console.log(`Wrote ${copies.length} files for Codex and OpenCode.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await sync(fileURLToPath(new URL("..", import.meta.url))).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
