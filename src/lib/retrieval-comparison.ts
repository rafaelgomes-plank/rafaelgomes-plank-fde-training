import "server-only";

import { generateText, type LanguageModel } from "ai";

import type { Embedder } from "@/lib/embeddings";
import { investigate } from "@/lib/investigate";
import { find, type SearchMode } from "@/lib/knowledge";
import {
  addTotals,
  costOf,
  DEFAULT_MAX_TOKENS,
  type Usage,
} from "@/lib/providers";

export const QUESTIONS = [
  "I joined 5 weeks ago. Right now, can I take a 700 course on the company, earn the bonus for referring a friend, book a week off, and add my partner to my health insurance? What does each one cost or require?",
  "A customer reports today that a shelf worth 260 arrived broken 9 days ago, and wants their money back. I'm a support agent. Is the report too late, what proof do I need, who approves the refund, do we collect the shelf, and can we still claim from the carrier?",
  "List every rule in our documents that uses a period of 2 business days.",
  "What are all the things a support lead approves or handles?",
  "My laptop and my phone were stolen at an airport abroad during a business trip. Who do I have to tell, who can help me on the spot, how soon do I get a replacement, and how do I sign in without the phone?",
  "I'm a manager, 2 years in, and I resign today, 16 December 2026. I took a 900 course in May 2026 and have 8 unused vacation days from this year. When is my last day, what do I owe for the course, and what happens to the 8 days?",
  "A customer bought a chair 45 days ago and it broke in normal use. An agent refused a refund because 30 days had passed. Was that right? And would it change if the customer had put it together wrong?",
  "How much does the company pay into my pension, and how much of my children's health insurance?",
  "A customer's order is already packed. They want to swap one item, send it to a new address, and move tomorrow's delivery appointment because they're ill. Which of these can I do, and what will they pay?",
  "I'm a support lead and a customer is owed 620. Can I approve it as two refunds of 310? Where does the money go, when does it arrive, and what if I notice at 16:00 that I sent the wrong amount today?",
];

export const RAG_CHUNKS = 5;

const RAG_INSTRUCTIONS = `You answer a question from sections of the company's documents.

Use only the sections you are given, and never guess. Copy limits, amounts and deadlines exactly. After each fact, put the path#heading of the section it comes from in brackets. If the sections don't answer the question, say so plainly.

Lead with the answer, in short, plain sentences.`;

export type Answer = { text: string; usage: Usage; dollars: number };

export type Models = {
  // Writes both answers.
  writer: LanguageModel;
  specialist: LanguageModel;
  embedder?: Embedder;
};

// Traditional RAG: the best chunks pasted into a single call.
async function answerFromChunks(
  question: string,
  model: LanguageModel,
  embedder: Embedder | undefined,
): Promise<Answer & { mode: SearchMode }> {
  const { mode, matches } = await find(
    question,
    embedder,
    undefined,
    RAG_CHUNKS,
  );
  const sections = matches.map(({ path, content }) => `[${path}]\n${content}`);
  const { text, usage } = await generateText({
    model,
    instructions: RAG_INSTRUCTIONS,
    prompt: `${sections.join("\n\n")}\n\nQuestion: ${question}`,
    maxOutputTokens: DEFAULT_MAX_TOKENS,
  });
  const spent: Usage = {
    input_tokens: usage.inputTokens ?? 0,
    output_tokens: usage.outputTokens ?? 0,
  };
  const id = typeof model === "string" ? model : model.modelId;
  return { text, mode, usage: spent, dollars: costOf(id, spent) };
}

async function answerWithAgent(
  question: string,
  { writer, specialist }: Models,
): Promise<Answer> {
  const run = await investigate(
    question,
    { analyst: writer, specialist },
    { web: false },
  );
  const usage: Usage = { input_tokens: 0, output_tokens: 0 };
  for (const spent of Object.values(run.usage)) addTotals(usage, spent);
  return { text: run.report, usage, dollars: run.total };
}

export type Compared = {
  question: string;
  rag: Answer & { mode: SearchMode };
  agent: Answer;
};

export async function compareQuestion(
  question: string,
  models: Models,
): Promise<Compared> {
  const rag = await answerFromChunks(question, models.writer, models.embedder);
  const agent = await answerWithAgent(question, models);
  return { question, rag, agent };
}
