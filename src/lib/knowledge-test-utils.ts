import { DIMENSIONS, type Embedder, EmbeddingError } from "@/lib/embeddings";

function hash(word: string): number {
  return [...word].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
}

// Stands in for Voyage: texts that share word beginnings get close vectors.
function vectorOf(text: string): number[] {
  const vector = Array.from({ length: DIMENSIONS }, () => 0);
  for (const word of text.toLowerCase().match(/[a-z]{4,}/g) ?? []) {
    vector[hash(word.slice(0, 5)) % DIMENSIONS] += 1;
  }
  // Cosine distance has no value for a vector of zeros.
  vector[0] += 0.01;
  return vector;
}

export const fakeEmbedder: Embedder = async (texts) => texts.map(vectorOf);

export const failingEmbedder: Embedder = async () => {
  throw new EmbeddingError("Voyage answered HTTP 500");
};
