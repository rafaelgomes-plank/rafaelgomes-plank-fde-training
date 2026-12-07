import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Notice } from "@/components/notice";

describe("Notice", () => {
  it("renders the title and message in an alert", () => {
    const markup = renderToStaticMarkup(
      <Notice title="Heads up">Your changes are saved.</Notice>,
    );

    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Heads up");
    expect(markup).toContain("Your changes are saved.");
  });

  it("omits the title when none is given", () => {
    const markup = renderToStaticMarkup(<Notice>Only a message.</Notice>);

    expect(markup).toContain("Only a message.");
    expect(markup).not.toContain('data-slot="alert-title"');
  });

  it("uses the destructive style for the destructive variant", () => {
    const markup = renderToStaticMarkup(
      <Notice variant="destructive">Something went wrong.</Notice>,
    );

    expect(markup).toContain("text-destructive");
  });
});
