import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  initialNewRequestFormState,
  type NewRequestFormState,
} from "@/app/requests/new/form-state";
import { NewRequestForm } from "@/components/new-request-form";

async function noopAction(state: NewRequestFormState) {
  return state;
}

function render(state: NewRequestFormState = initialNewRequestFormState()) {
  return renderToStaticMarkup(
    <NewRequestForm
      action={noopAction}
      initialState={state}
      teams={["operations", "finance"]}
      defaultTeam="support"
      priorities={["low", "normal", "high"]}
    />,
  );
}

describe("NewRequestForm", () => {
  it("renders a labelled field for each request property", () => {
    const markup = render();

    for (const field of ["title", "details", "team", "priority"]) {
      expect(markup).toContain(`for="${field}"`);
      expect(markup).toContain(`name="${field}"`);
    }
    expect(markup).toContain("Submit request");
  });

  it("adds the browser's quick checks", () => {
    const markup = render();

    expect(markup).toMatch(/<input[^>]*required[^>]*maxLength="120"/);
    expect(markup).toMatch(/<textarea[^>]*required[^>]*maxLength="10000"/);
  });

  it('offers "Select a team" first, then the given teams', () => {
    const markup = render();

    expect(markup).toMatch(
      /<option[^>]*value=""[^>]*>Select a team<\/option><option[^>]*value="operations"[^>]*>Operations<\/option><option[^>]*value="finance"/,
    );
    expect(markup).toContain(
      "If no team is selected, the request goes to Support.",
    );
  });

  it("selects the starting priority", () => {
    const markup = render(initialNewRequestFormState({ priority: "normal" }));

    expect(markup).toMatch(/<option[^>]*value="normal"[^>]*selected=""/);
  });

  it("shows each error under its field and keeps the submitted values", () => {
    const markup = render({
      values: {
        title: "ab",
        details: "Some details",
        team: "finance",
        priority: "high",
      },
      errors: { title: ["Title must be at least 3 characters."] },
      attempt: 1,
    });

    expect(markup).toContain('value="ab"');
    expect(markup).toContain("Some details");
    expect(markup).toMatch(/<option[^>]*value="finance"[^>]*selected=""/);
    expect(markup).toMatch(
      /aria-invalid="true"[^>]*aria-describedby="title-error"/,
    );
    expect(markup).toMatch(
      /id="title-error"[^>]*>Title must be at least 3 characters\./,
    );
  });
});
