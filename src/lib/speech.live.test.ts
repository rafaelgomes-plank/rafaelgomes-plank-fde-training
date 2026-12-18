import { describe, expect, it } from "vitest";

import { speak } from "@/lib/cartesia";
import { transcribe } from "@/lib/cohere";
import { getEnv } from "@/lib/env";

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean);

describe("live speech", () => {
  const { COHERE_API_KEY, CARTESIA_API_KEY } = getEnv();

  it.skipIf(!COHERE_API_KEY || !CARTESIA_API_KEY)(
    "hears the same words Cartesia speaks",
    async () => {
      const line = "The label printer in the warehouse prints blank labels.";

      const audio = await speak(line, "en");
      const text = await transcribe(
        new Blob([audio], { type: "audio/mpeg" }),
        "en",
      );

      expect(words(text)).toEqual(words(line));
    },
  );
});
