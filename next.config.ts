import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // These load files from their own folders at runtime: WASM, or ffmpeg and ffprobe.
  serverExternalPackages: [
    "@electric-sql/pglite",
    "@electric-sql/pglite-pgvector",
    "tiktoken",
    "ffmpeg-static",
    "@ffprobe-installer/ffprobe",
  ],
  // The chat and the investigations read the knowledge base at runtime.
  outputFileTracingIncludes: {
    "/api/chat": ["./content/knowledge/**/*.md"],
    // ffprobe-installer picks its platform's package at runtime, which tracing can't follow.
    "/requests/[id]": [
      "./content/knowledge/**/*.md",
      "./node_modules/.pnpm/ffmpeg-static@*/node_modules/ffmpeg-static/ffmpeg",
      "./node_modules/.pnpm/@ffprobe-installer+*/node_modules/@ffprobe-installer/*/ffprobe",
    ],
  },
  experimental: {
    // Recordings reach their action as a form upload. Vercel still caps a body at 4.5 MB.
    serverActions: { bodySizeLimit: "50mb" },
    // src/proxy.ts runs on the request page, and would cut a body off at 10 MB.
    proxyClientMaxBodySize: "50mb",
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
