import { useActionState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { PromptFormState } from "@/app/admin/prompts/actions";
import { PromptVersions } from "@/components/prompt-versions";

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useActionState: vi.fn(),
}));

async function saveShares(state: PromptFormState) {
  return state;
}

async function saveVersion(state: PromptFormState) {
  return state;
}

function render(splitState: PromptFormState) {
  vi.mocked(useActionState).mockImplementation(((action: unknown) => [
    action === saveShares ? splitState : { attempt: 0 },
    () => {},
    false,
  ]) as unknown as typeof useActionState);
  return renderToStaticMarkup(
    <PromptVersions
      name="workbot/system"
      versions={[
        { version: 1, note: "Seed", date: "Dec 1", share: 100, text: "One" },
        { version: 2, note: "Short", date: "Dec 2", share: 0, text: "Two" },
      ]}
      saveShares={saveShares}
      saveVersion={saveVersion}
      maxText={100}
      maxNote={100}
    />,
  );
}

function boxes(markup: string) {
  return (markup.match(/<input[^>]*name="share-\d+"[^>]*>/g) ?? []).map(
    (input) => /value="([^"]*)"/.exec(input)?.[1],
  );
}

describe("PromptVersions", () => {
  it("starts each box at the saved share", () => {
    expect(boxes(render({ attempt: 0 }))).toEqual(["100", "0"]);
  });

  it("shows the problem and keeps the typed shares of a refused split", () => {
    const markup = render({
      problem: "Shares must add up to 100.",
      shares: { 1: "60", 2: "60" },
      attempt: 1,
    });

    expect(markup).toContain("Shares must add up to 100.");
    expect(boxes(markup)).toEqual(["60", "60"]);
  });
});
