import { useActionState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  DisabledWhileBusy,
  InvestigateForm,
  InvestigationProblem,
  InvestigationScope,
  RecordingProblem,
} from "@/components/investigation-scope";

vi.mock("@/app/requests/[id]/actions", () => ({
  investigateRequest: vi.fn(),
  attachRecording: vi.fn(),
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useActionState: vi.fn(),
}));

type Run = { problem?: string; pending?: boolean };

// The scope's first action state is the investigation's, the second the upload's.
function render(investigation: Run, upload: Run = {}) {
  vi.mocked(useActionState)
    .mockReturnValueOnce([
      { problem: investigation.problem },
      vi.fn(),
      Boolean(investigation.pending),
    ])
    .mockReturnValueOnce([
      { problem: upload.problem },
      vi.fn(),
      Boolean(upload.pending),
    ]);
  return renderToStaticMarkup(
    <InvestigationScope>
      <DisabledWhileBusy>
        <button>Mark as Done</button>
      </DisabledWhileBusy>
      <InvestigateForm requestId={crypto.randomUUID()} again={false} />
      <InvestigationProblem />
      <RecordingProblem />
    </InvestigationScope>,
  );
}

describe("InvestigationScope", () => {
  it("disables the page's other actions only while a run is active", () => {
    expect(render({ pending: true })).toContain('<fieldset disabled=""');
    expect(render({})).not.toContain('disabled=""');
  });

  it("disables the other actions and Investigate while a recording is read", () => {
    const markup = render({}, { pending: true });

    expect(markup).toContain('<fieldset disabled=""');
    expect(markup).toMatch(
      /<button[^>]*disabled=""[^>]*>Investigate<\/button>/,
    );
  });

  it("shows why the last run saved nothing, until another starts", () => {
    expect(render({ problem: "It ran out of time." })).toContain(
      "It ran out of time.",
    );
    expect(
      render({ problem: "It ran out of time.", pending: true }),
    ).not.toContain("It ran out of time.");
  });

  it("shows why the last upload saved nothing, until another starts", () => {
    expect(render({}, { problem: "Not a video." })).toContain("Not a video.");
    expect(
      render({}, { problem: "Not a video.", pending: true }),
    ).not.toContain("Not a video.");
  });
});
