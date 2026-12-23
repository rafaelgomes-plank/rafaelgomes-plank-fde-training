import { defineConfig, mergeConfig } from "vitest/config";

import base from "./vitest.config.mjs";

const url = process.env.DATABASE_URL;

// Without a server the tests would clear the tables in `.data/pg`.
if (!/^postgres(ql)?:\/\//.test(url ?? "")) {
  throw new Error(
    "Set DATABASE_URL to a temporary Postgres with pgvector: the tests clear its tables.",
  );
}

export default mergeConfig(
  base,
  defineConfig({
    test: {
      env: { DATABASE_URL: url },
      // The files share one database.
      fileParallelism: false,
      // Runs its own stand-in server and data directories.
      exclude: ["src/lib/db.test.ts"],
    },
  }),
);
