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
  // silero-vad's 17 MB of model and runtime, loaded on every call.
  async headers() {
    return [
      {
        source: "/vad/:file*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
    ];
  },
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
