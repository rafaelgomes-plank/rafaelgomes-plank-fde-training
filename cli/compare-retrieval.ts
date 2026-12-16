import { closeDatabase } from "@/lib/db";
import { getEmbedder } from "@/lib/embeddings";
import { languageModel } from "@/lib/models";
import { printable } from "@/lib/printable";
import type { Usage } from "@/lib/providers";
import {
  type Answer,
  type Compared,
  compareQuestion,
  QUESTIONS,
} from "@/lib/retrieval-comparison";

function tokens({ input_tokens, output_tokens }: Usage): string {
  return `${input_tokens} tokens in, ${output_tokens} out`;
}

function answerBlock(name: string, { text, usage }: Answer): string {
  return `--- ${name}: ${tokens(usage)}
${printable(text.trim())}`;
}

function print(number: number, { question, rag, agent }: Compared) {
  console.log(`
=== ${number}. ${question}

${answerBlock(`RAG, searched by ${rag.mode}`, rag)}

${answerBlock("Agent", agent)}`);
}

function total(name: string, answers: Answer[]): string {
  const sum = (key: "input_tokens" | "output_tokens") =>
    answers.reduce((all, { usage }) => all + usage[key], 0);
  return `${name}: ${tokens({
    input_tokens: sum("input_tokens"),
    output_tokens: sum("output_tokens"),
  })}`;
}

async function main() {
  const models = {
    model: languageModel("anthropic", "claude-haiku-5-5"),
    embedder: getEmbedder(),
  };
  const results: Compared[] = [];
  for (const question of QUESTIONS) {
    const compared = await compareQuestion(question, models);
    results.push(compared);
    print(results.length, compared);
  }
  console.log(`
=== Totals
${total(
  "RAG",
  results.map(({ rag }) => rag),
)}
${total(
  "Agent",
  results.map(({ agent }) => agent),
)}`);
}

main()
  .catch((error: Error) => {
    console.error(`Error: ${printable(error.message)}`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
