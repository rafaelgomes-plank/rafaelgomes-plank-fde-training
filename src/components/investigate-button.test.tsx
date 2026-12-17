import { useFormStatus } from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { InvestigateButton } from "@/components/investigate-button";

vi.mock("react-dom", async (original) => ({
  ...(await original<typeof import("react-dom")>()),
  useFormStatus: vi.fn(() => ({ pending: false })),
}));

describe("InvestigateButton", () => {
  it.each([
    [false, "Investigate"],
    [true, "Investigate again"],
  ])("when again is %s, is active and says %s", (again, label) => {
    const markup = renderToStaticMarkup(<InvestigateButton again={again} />);

    expect(markup).toContain(`>${label}</button>`);
    expect(markup).not.toContain("disabled=");
    expect(markup).not.toContain("<svg");
  });

  it("is disabled and shows a spinner while the action runs", () => {
    vi.mocked(useFormStatus).mockReturnValueOnce({
      pending: true,
    } as ReturnType<typeof useFormStatus>);
    const markup = renderToStaticMarkup(<InvestigateButton again />);

    expect(markup).toContain("Investigating…");
    expect(markup).toContain('disabled=""');
    expect(markup).toContain("animate-spin");
    expect(markup).not.toContain("Investigate again");
  });
});
