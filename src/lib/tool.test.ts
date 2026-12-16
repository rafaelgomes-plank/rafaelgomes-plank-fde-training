import { expect, it } from "vitest";
import { z } from "zod";

import { tool } from "@/lib/tool";

const repeat = tool({
  name: "repeat",
  description: "Repeats a word.",
  input: z.object({ word: z.string().trim(), times: z.number().default(2) }),
  run: async ({ word, times }) => ({ ok: true, output: word.repeat(times) }),
});

it("applies the schema's defaults when a caller runs the tool directly", async () => {
  expect(await repeat.run({ word: " ha " })).toEqual({
    ok: true,
    output: "haha",
  });
});

it("rejects invalid input before it runs", async () => {
  await expect(repeat.run({ word: 5 } as never)).rejects.toThrow(z.ZodError);
});

it("describes the input as the model sends it, with defaults optional", () => {
  expect(repeat.inputSchema).toMatchObject({
    type: "object",
    required: ["word"],
  });
});
