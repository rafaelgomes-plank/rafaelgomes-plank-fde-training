// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
