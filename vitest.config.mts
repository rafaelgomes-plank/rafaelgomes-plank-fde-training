import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    alias: {
      "@/": fileURLToPath(new URL("./src/", import.meta.url)),
      // Tests run outside React Server Components, where server-only throws.
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
});
