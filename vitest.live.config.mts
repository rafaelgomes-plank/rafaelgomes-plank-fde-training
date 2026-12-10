import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// KEY=value lines, as `--env-file` reads them: `export ` and matching quotes are stripped.
function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const lines = readFileSync(path, "utf8")
    .split("\n")
    .map((l) => l.trim());
  const pairs = lines.filter((l) => l.includes("=") && !l.startsWith("#"));
  const unquote = (v: string) => v.trim().replace(/^(["'])(.*)\1$/, "$2");
  const split = (l: string) => l.replace(/^export\s+/, "").split(/=(.*)/);
  return Object.fromEntries(
    pairs.map((l) => split(l)).map(([k, v]) => [k.trim(), unquote(v)]),
  );
}

// Calls the real APIs: run with `pnpm test:live`, never in CI.
export default defineConfig({
  test: {
    include: ["src/**/*.live.test.ts"],
    env: readEnvFile(".env.local"),
    testTimeout: 180_000,
    alias: {
      "@/": fileURLToPath(new URL("./src/", import.meta.url)),
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
});
