// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { InboxUpload } from "@/components/inbox-upload";

afterEach(cleanup);

describe("InboxUpload", () => {
  it("shows a sentence under the button when the upload is rejected", async () => {
    const action = vi.fn(async () => {
      throw new Error("Body exceeded 1 MB limit");
    });
    const { container } = render(<InboxUpload action={action} />);

    await userEvent.upload(
      container.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(["%PDF"], "a.pdf", { type: "application/pdf" }),
    );

    expect(
      await screen.findByText(
        "Something went wrong. Check your connection and try again.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Upload documents" }),
    ).toBeTruthy();
  });
});
