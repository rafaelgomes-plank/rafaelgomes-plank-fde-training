import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { chatModel } from "@/lib/chat";
import { closeDatabase } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { RequestTeam } from "@/lib/request-model";
import { MAX_SAY_LENGTH, voiceTurn } from "@/lib/voice";
import type { Turn } from "@/lib/voice-model";

// Never the database in .env.local: this test files a request.
beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "memory://");
  vi.stubEnv("VERCEL_ENV", undefined);
  await closeDatabase();
});

afterAll(async () => {
  await closeDatabase();
  vi.unstubAllEnvs();
});

describe("live voice call", () => {
  it.skipIf(!getEnv().ANTHROPIC_API_KEY)(
    "files a caller's report on the small model",
    async () => {
      vi.stubEnv("CHAT_PROVIDER", "anthropic");
      const model = chatModel("small");
      const turns: Turn[] = [
        {
          speaker: "caller",
          text: "Hi, the label printer in the warehouse prints blank labels since this morning, so we can't ship orders. I already changed the roll and restarted it.",
        },
      ];
      const answers = [
        "It's the Zebra printer at the packing station on floor 2.",
        "It's urgent, nothing has shipped today.",
        "That's all I know.",
      ];

      for (const answer of answers) {
        const reply = await voiceTurn(turns, model);
        expect(reply.say.length).toBeLessThanOrEqual(MAX_SAY_LENGTH);
        if (reply.done) {
          expect(reply.request.team).toBe(RequestTeam.Operations);
          expect(reply.say).toContain(reply.request.title);
          return;
        }
        turns.push(
          { speaker: "workbot", text: reply.say },
          { speaker: "caller", text: answer },
        );
      }
      throw new Error("WorkBot asked more than 2 questions");
    },
  );
});
