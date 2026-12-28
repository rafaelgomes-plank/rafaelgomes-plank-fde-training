import { describe, expect, it } from "vitest";

import { readGolden, readIntake } from "@/lib/eval";
import { readLabels } from "@/lib/extract-eval";

// Each reader refuses a file with an invalid case, or one without a source.
const chat = await readGolden();
const messages = await readIntake();
const documents = Object.values(await readLabels());

const isSmoke = ({ smoke }: { smoke?: true }) => smoke === true;

describe("the eval cases", () => {
  it.each([
    ["chat", chat],
    ["extract", documents],
    ["triage", messages],
  ])("are at least 30 for %s", (_, cases) => {
    expect(cases.length).toBeGreaterThanOrEqual(30);
  });

  it.each([
    ["chat", chat],
    ["triage", messages],
  ])("have an id of their own in %s", (_, cases) => {
    expect(new Set(cases.map(({ id }) => id)).size).toBe(cases.length);
  });
});

describe("the smoke cases", () => {
  it("are 2 of each chat kind", () => {
    const kinds = chat.filter(isSmoke).map(({ kind }) => kind);

    expect(kinds.sort()).toEqual([
      ...["action", "action", "answer", "answer", "escalate", "escalate"],
      ...["refuse", "refuse", "safety", "safety"],
    ]);
  });

  it("are 1 document of each kind", () => {
    const kinds = documents.filter(isSmoke).map(({ kind }) => kind);

    expect(kinds.sort()).toEqual(["email", "invoice", "job", "letter"]);
  });

  it("are 4 messages that cover the 3 teams", () => {
    const teams = messages.filter(isSmoke).map(({ team }) => team);

    expect(teams).toHaveLength(4);
    expect(new Set(teams).size).toBe(3);
  });
});
