import { APICallError } from "ai";
import { beforeEach, describe, expect, it } from "vitest";

import { scriptedModel } from "@/lib/chat-test-utils";
import { InvalidTriageError } from "@/lib/intake";
import { ChatUnavailableError } from "@/lib/models";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import { listRequests } from "@/lib/requests";
import { clearRequests } from "@/lib/test-db";
import { InvalidVoiceError, voiceTurn } from "@/lib/voice";
import type { Turn } from "@/lib/voice-model";

const question = "Which floor is the printer on?";
const report: Turn = {
  speaker: "caller",
  text: "The label printer prints blank labels.",
};
const answer: Turn = {
  speaker: "caller",
  text: "Floor 2, since this morning.",
};
const printer = {
  title: "Label printer on floor 2 prints blank labels",
  details: "The label printer on floor 2 prints blank labels.",
  team: RequestTeam.Operations,
  priority: RequestPriority.High,
};

const line = (say: string, done: boolean) => ({
  text: JSON.stringify({ say, done }),
});

beforeEach(clearRequests);

describe("voiceTurn", () => {
  it("asks a question, then files the caller's words and names the team and title", async () => {
    const prompts: string[] = [];
    const model = scriptedModel(
      line(question, false),
      line("Thanks, filing it now.", true),
      (options) => {
        prompts.push(JSON.stringify(options.prompt));
        return scriptedModel({ text: JSON.stringify(printer) }).doGenerate(
          options,
        );
      },
    );

    expect(await voiceTurn([report], model)).toEqual({
      say: question,
      done: false,
    });

    const filed = await voiceTurn(
      [report, { speaker: "workbot", text: question }, answer],
      model,
    );

    expect(filed).toMatchObject({
      say: `I've filed "${printer.title}" with the Operations team. Goodbye.`,
      done: true,
      request: printer,
    });
    expect(await listRequests()).toHaveLength(1);
    expect(prompts[0]).toContain(
      "The label printer prints blank labels.\\\\n\\\\nFloor 2, since this morning.",
    );
    expect(prompts[0]).not.toContain(question);
  });

  it("files the request once WorkBot has asked 2 questions", async () => {
    const asked: Turn = { speaker: "workbot", text: question };
    const model = scriptedModel(line("Anything else?", false), {
      text: JSON.stringify(printer),
    });

    const filed = await voiceTurn(
      [report, asked, answer, asked, answer],
      model,
    );

    expect(filed).toMatchObject({ done: true, request: printer });
    expect(await listRequests()).toHaveLength(1);
  });

  it("doesn't count WorkBot lines that ask nothing", async () => {
    const told: Turn = { speaker: "workbot", text: "Got it." };
    const model = scriptedModel(line(question, false));

    expect(
      await voiceTurn([report, told, answer, told, answer], model),
    ).toEqual({ say: question, done: false });
  });

  it("asks once more when a line is over 300 characters", async () => {
    const model = scriptedModel(
      line("a".repeat(301), false),
      line(question, false),
    );

    expect(await voiceTurn([report], model)).toEqual({
      say: question,
      done: false,
    });
  });

  it("throws InvalidVoiceError when the second line is also over 300 characters", async () => {
    const model = scriptedModel(
      line("a".repeat(301), false),
      line("b".repeat(301), false),
    );

    await expect(voiceTurn([report], model)).rejects.toThrow(InvalidVoiceError);
  });

  it("throws InvalidTriageError and files nothing when intake can't file", async () => {
    const model = scriptedModel(line("Filing it.", true), {
      text: JSON.stringify({ ...printer, title: "a".repeat(121) }),
    });

    await expect(voiceTurn([report], model)).rejects.toThrow(
      InvalidTriageError,
    );
    expect(await listRequests()).toEqual([]);
  });

  it("throws ChatUnavailableError without the provider's message when the call fails", async () => {
    const model = scriptedModel(() => {
      throw new APICallError({
        message: `Rejected: ${report.text}`,
        url: "https://api.test",
        requestBodyValues: {},
        statusCode: 400,
      });
    });

    const error = await voiceTurn([report], model).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ChatUnavailableError);
    expect(String(error)).not.toContain(report.text);
  });
});
