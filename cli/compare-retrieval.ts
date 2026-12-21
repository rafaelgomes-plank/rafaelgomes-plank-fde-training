import { closeDatabase } from "@/lib/db";
import { getEmbedder } from "@/lib/embeddings";
import { languageModel } from "@/lib/models";
import { printable } from "@/lib/printable";
import { addTotals, type Usage } from "@/lib/providers";
import {
  type Answer,
  type Compared,
  compareQuestion,
  type Models,
  QUESTIONS,
} from "@/lib/retrieval-comparison";

type Spent = Pick<Answer, "usage" | "dollars">;

function spent({ usage, dollars }: Spent): string {
  return `${usage.input_tokens} tokens in, ${usage.output_tokens} out, $${dollars.toFixed(4)}`;
}

function answerBlock(name: string, { text, ...cost }: Answer): string {
  return `--- ${name}: ${spent(cost)}
${printable(text.trim())}`;
}

function print(number: number, { question, rag, agent }: Compared) {
  console.log(`
=== ${number}. ${question}

${answerBlock(`RAG, searched by ${rag.mode}`, rag)}

${answerBlock("Agent", agent)}`);
}

function total(name: string, answers: Answer[]): string {
  const usage: Usage = { input_tokens: 0, output_tokens: 0 };
  for (const answer of answers) addTotals(usage, answer.usage);
  const dollars = answers.reduce((all, answer) => all + answer.dollars, 0);
  return `${name}: ${spent({ usage, dollars })}`;
}

async function main() {
  const models: Models = {
    writer: languageModel("anthropic", "claude-sonnet-5-5"),
    specialist: languageModel("anthropic", "claude-haiku-5-5"),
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
