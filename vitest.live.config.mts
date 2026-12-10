import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// KEY=value lines; blank lines and # comments are skipped.
function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const lines = readFileSync(path, "utf8")
    .split("\n")
    .map((l) => l.trim());
  const pairs = lines.filter((l) => l.includes("=") && !l.startsWith("#"));
  const split = (l: string) => [
    l.slice(0, l.indexOf("=")),
    l.slice(l.indexOf("=") + 1),
  ];
  return Object.fromEntries(pairs.map(split));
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
