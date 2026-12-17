import { useActionState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  DisabledWhileInvestigating,
  InvestigationProblem,
  InvestigationScope,
} from "@/components/investigation-scope";

vi.mock("@/app/requests/[id]/actions", () => ({ investigateRequest: vi.fn() }));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useActionState: vi.fn(),
}));

function render(problem: string | undefined, pending: boolean) {
  vi.mocked(useActionState).mockReturnValue([{ problem }, vi.fn(), pending]);
  return renderToStaticMarkup(
    <InvestigationScope>
      <DisabledWhileInvestigating>
        <button>Mark as Done</button>
      </DisabledWhileInvestigating>
      <InvestigationProblem />
    </InvestigationScope>,
  );
}

describe("InvestigationScope", () => {
  it("disables the page's other actions only while a run is active", () => {
    expect(render(undefined, true)).toContain('<fieldset disabled=""');
    expect(render(undefined, false)).not.toContain("disabled");
  });

  it("shows why the last run saved nothing, until another starts", () => {
    expect(render("It ran out of time.", false)).toContain(
      "It ran out of time.",
    );
    expect(render("It ran out of time.", true)).not.toContain(
      "It ran out of time.",
    );
  });
});
