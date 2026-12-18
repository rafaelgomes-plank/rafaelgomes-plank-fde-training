// Copies silero-vad's model and worklet, and the onnxruntime files it loads,
// into public/vad so the browser loads them from our own site.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const vadWeb = dirname(require.resolve("@ricky0123/vad-web/package.json"));
// The onnxruntime-web that vad-web itself loads, so the versions match.
const onnxDist = dirname(
  createRequire(join(vadWeb, "package.json")).resolve("onnxruntime-web/wasm"),
);

const target = join(import.meta.dirname, "..", "public", "vad");
const files = [
  join(vadWeb, "dist", "silero_vad_v5.onnx"),
  join(vadWeb, "dist", "vad.worklet.bundle.min.js"),
  join(onnxDist, "ort-wasm-simd-threaded.wasm"),
  join(onnxDist, "ort-wasm-simd-threaded.mjs"),
];

mkdirSync(target, { recursive: true });
for (const file of files)
  copyFileSync(file, join(target, file.split("/").at(-1)!));
console.log(`Copied ${files.length} silero-vad files to public/vad`);
