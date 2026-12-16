import { closeDatabase } from "@/lib/db";
import { getEmbedder } from "@/lib/embeddings";
import { indexKnowledge } from "@/lib/knowledge";

async function main() {
  const embedder = getEmbedder();
  try {
    const { documents, chunks, changed } = await indexKnowledge(embedder);
    console.log(
      `Indexed ${documents} documents in ${chunks} chunks. Changed: ${changed.join(", ") || "none"}.`,
    );
    if (!embedder) {
      console.log(
        "VOYAGE_API_KEY is not set, so the changed chunks have no embeddings.",
      );
    }
  } catch (error) {
    console.error(
      `The index wasn't changed. ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  } finally {
    await closeDatabase();
  }
}

main();
