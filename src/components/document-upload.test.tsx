// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { redirect } from "next/navigation";
import { Component, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DocumentUpload } from "@/components/document-upload";
import { DOCUMENT_READ_FAILED, WRONG_TYPE } from "@/lib/document-limits";

function renderUpload(
  action = vi.fn(async () => ({ problem: DOCUMENT_READ_FAILED })),
) {
  const { container } = render(<DocumentUpload action={action} />);
  const input =
    container.querySelector<HTMLInputElement>('input[type="file"]')!;
  return { input, action };
}

class ErrorBoundary extends Component<
  { onError: (error: unknown) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

afterEach(cleanup);

describe("DocumentUpload", () => {
  it("accepts PDF, PNG, JPEG and WebP files", () => {
    expect(renderUpload().input.accept).toBe(
      ".pdf,image/png,image/jpeg,image/webp",
    );
  });

  it("shows the server's sentence under the button when filing fails", async () => {
    const { input, action } = renderUpload();

    await userEvent.upload(
      input,
      new File(["%PDF"], "a.pdf", { type: "application/pdf" }),
    );

    await waitFor(() => expect(action).toHaveBeenCalledOnce());
    expect(await screen.findByText(DOCUMENT_READ_FAILED)).toBeTruthy();
  });

  it("shows a sentence when the call is rejected", async () => {
    const { input } = renderUpload(
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );

    await userEvent.upload(
      input,
      new File(["%PDF"], "a.pdf", { type: "application/pdf" }),
    );

    expect(
      await screen.findByText(
        "Something went wrong. Check your connection and try again.",
      ),
    ).toBeTruthy();
  });

  it("lets the redirect to the filed request through", async () => {
    const caught = vi.fn();
    const action = vi.fn(async () => redirect("/requests/1"));
    const { container } = render(
      <ErrorBoundary onError={caught}>
        <DocumentUpload action={action} />
      </ErrorBoundary>,
      // React reports what the boundary catches; keep the output clean.
      { onCaughtError: () => {} },
    );

    await userEvent.upload(
      container.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(["%PDF"], "a.pdf", { type: "application/pdf" }),
    );

    await waitFor(() => expect(caught).toHaveBeenCalled());
    expect(caught.mock.calls[0][0].digest).toContain("NEXT_REDIRECT");
  });

  it("refuses a file of the wrong type without sending it", async () => {
    const { input, action } = renderUpload();

    await userEvent.upload(
      input,
      new File(["hi"], "notes.txt", { type: "text/plain" }),
      { applyAccept: false },
    );

    expect(await screen.findByText(WRONG_TYPE)).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });
});
