import { useFormStatus } from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { PendingButton } from "@/components/pending-button";

vi.mock("react-dom", async (original) => ({
  ...(await original<typeof import("react-dom")>()),
  useFormStatus: vi.fn(() => ({ pending: false })),
}));

function pending() {
  vi.mocked(useFormStatus).mockReturnValueOnce({
    pending: true,
  } as ReturnType<typeof useFormStatus>);
}

describe("PendingButton", () => {
  it("shows its label while its form is idle", () => {
    const markup = renderToStaticMarkup(
      <PendingButton busyLabel="Reading…">Attach recording</PendingButton>,
    );

    expect(markup).toContain(">Attach recording</button>");
    expect(markup).not.toContain("disabled=");
    expect(markup).not.toContain("animate-spin");
  });

  it("shows a spinner and its busy label while its form runs", () => {
    pending();
    const markup = renderToStaticMarkup(
      <PendingButton busyLabel="Reading recording…">
        Attach recording
      </PendingButton>,
    );

    expect(markup).toContain("Reading recording…");
    expect(markup).toContain('disabled=""');
    expect(markup).toContain("animate-spin");
    expect(markup).not.toContain("Attach recording");
  });

  it("can be disabled while another action runs", () => {
    const markup = renderToStaticMarkup(
      <PendingButton busyLabel="Asking…" disabled>
        Ask
      </PendingButton>,
    );

    expect(markup).toContain('disabled=""');
    expect(markup).toContain(">Ask</button>");
  });
});
