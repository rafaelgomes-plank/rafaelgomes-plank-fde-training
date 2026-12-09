import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // One database in memory per test process: no Postgres server needed.
    env: { DATABASE_URL: "memory://" },
    alias: {
      "@/": fileURLToPath(new URL("./src/", import.meta.url)),
      // server-only throws outside React Server Components.
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
});
