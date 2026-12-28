import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EvalScoreboard } from "@/components/eval-scoreboard";

const figures = { mean: 0.9, deviation: 0.2, scores: 64, hardFailures: 0 };
const run = {
  ...figures,
  date: "2026-12-28T05:00:00Z",
  commit: "abc1234",
  task: "chat",
  route: "anthropic/small",
  prompt: "3fa9c1d",
  runs: 2,
  smoke: figures,
};
const nothing = { entries: [], fallbacks: [], frameworks: [], fleets: {} };

describe("EvalScoreboard", () => {
  it("shows each run with its margin and commit, newest first", () => {
    const newer = { ...run, commit: "def5678" };

    const markup = renderToStaticMarkup(
      <EvalScoreboard {...nothing} entries={[run, newer]} />,
    );

    // 1.96 * 0.2 / sqrt(64)
    expect(markup).toContain("±0.05");
    expect(markup.indexOf("def5678")).toBeLessThan(markup.indexOf("abc1234"));
  });

  it("says when a section is empty", () => {
    const markup = renderToStaticMarkup(<EvalScoreboard {...nothing} />);

    expect(markup.match(/No recorded runs\./g)).toHaveLength(3);
    expect(markup).toContain("No call moved to another model.");
    expect(markup).toContain("No comparison of the frameworks.");
    expect(markup).toContain("No fleet has reported.");
  });
});
