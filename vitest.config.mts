import { fileURLToPath } from "node:url";

import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Live tests call the real APIs: `pnpm test:live` runs them.
    exclude: [...configDefaults.exclude, "src/**/*.live.test.ts"],
    // One database in memory per test process: no Postgres server needed.
    env: { DATABASE_URL: "memory://" },
    // A file's first query opens its database, which takes seconds on a busy machine.
    testTimeout: 15_000,
    hookTimeout: 30_000,
    alias: {
      "@/": fileURLToPath(new URL("./src/", import.meta.url)),
      // server-only throws outside React Server Components.
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
});
