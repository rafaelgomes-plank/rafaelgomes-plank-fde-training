import "server-only";

import { z } from "zod";

import { getEnv } from "@/lib/env";

export const VOYAGE_URL = "https://api.voyageai.com/v1/embeddings";

const MODEL = "voyage-4";

// The size of the `embedding` column: a model with another size needs its own column.
export const DIMENSIONS = 1024;

// Voyage takes up to 1,000 texts and 320,000 tokens in one request.
const BATCH_SIZE = 500;

const TIMEOUT_MS = { query: 5_000, document: 60_000 };

// Voyage embeds a question differently from the text that answers it.
export type TextKind = keyof typeof TIMEOUT_MS;

// One vector for each text, in the same order.
export type Embedder = (texts: string[], kind: TextKind) => Promise<number[][]>;

export class EmbeddingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingError";
  }
}

const responseSchema = z.object({
  data: z.array(
    z.object({
      index: z.number().int(),
      embedding: z.array(z.number()).length(DIMENSIONS),
    }),
  ),
});

async function post(
  texts: string[],
  kind: TextKind,
  key: string,
): Promise<Response> {
  try {
    return await fetch(VOYAGE_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model: MODEL, input: texts, input_type: kind }),
      signal: AbortSignal.timeout(TIMEOUT_MS[kind]),
    });
  } catch (error) {
    throw new EmbeddingError(
      `Couldn't reach Voyage: ${(error as Error).message}`,
    );
  }
}

// Voyage's reason tells a rate limit from a wrong key.
async function refusal(response: Response): Promise<EmbeddingError> {
  const body = await response.json().catch(() => undefined);
  const { data } = z.object({ detail: z.string() }).safeParse(body);
  const reason = data ? `: ${data.detail.slice(0, 300)}` : "";
  return new EmbeddingError(`Voyage answered HTTP ${response.status}${reason}`);
}

async function embedBatch(
  texts: string[],
  kind: TextKind,
  key: string,
): Promise<number[][]> {
  const response = await post(texts, kind, key);
  if (!response.ok) throw await refusal(response);
  const parsed = responseSchema.safeParse(
    await response.json().catch(() => undefined),
  );
  if (!parsed.success || parsed.data.data.length !== texts.length) {
    throw new EmbeddingError("Voyage sent an unexpected reply");
  }
  return parsed.data.data
    .toSorted((a, b) => a.index - b.index)
    .map(({ embedding }) => embedding);
}

function voyage(key: string): Embedder {
  return async (texts, kind) => {
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += BATCH_SIZE) {
      const batch = texts.slice(start, start + BATCH_SIZE);
      vectors.push(...(await embedBatch(batch, kind, key)));
    }
    return vectors;
  };
}

// Undefined without a key, so search uses words only.
export function getEmbedder(): Embedder | undefined {
  const key = getEnv().VOYAGE_API_KEY;
  return key ? voyage(key) : undefined;
}
