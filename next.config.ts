import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // PGlite and tiktoken load their WASM files from their own folders at runtime.
  serverExternalPackages: [
    "@electric-sql/pglite",
    "@electric-sql/pglite-pgvector",
    "tiktoken",
  ],
  // The chat and the investigations read the knowledge base at runtime.
  outputFileTracingIncludes: {
    "/api/chat": ["./content/knowledge/**/*.md"],
    "/requests/[id]": ["./content/knowledge/**/*.md"],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
