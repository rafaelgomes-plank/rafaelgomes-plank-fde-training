// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FileUpload } from "@/components/file-upload";

function renderUpload(
  action: (formData: FormData) => Promise<void>,
  check?: (files: File[]) => string | undefined,
  onRefuse?: (problem?: string) => void,
) {
  const { container } = render(
    <FileUpload
      action={action}
      name="document"
      accept=".pdf"
      label="File it from a document"
      busyLabel="Reading document…"
      check={check}
      onRefuse={onRefuse}
    >
      <input type="hidden" name="extra" value="1" />
    </FileUpload>,
  );
  return container.querySelector<HTMLInputElement>('input[type="file"]')!;
}

const pdf = () => new File(["%PDF"], "a.pdf", { type: "application/pdf" });

afterEach(cleanup);

describe("FileUpload", () => {
  it("submits as soon as a file is chosen, and shows its busy label meanwhile", async () => {
    let finish = () => {};
    const action = vi.fn<(formData: FormData) => Promise<void>>(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const input = renderUpload(action);

    await userEvent.upload(input, pdf());

    await waitFor(() => expect(action).toHaveBeenCalledOnce());
    expect(action.mock.calls[0][0].get("extra")).toBe("1");
    expect(input.name).toBe("document");
    const busy = await screen.findByRole("button", {
      name: "Reading document…",
    });
    expect((busy as HTMLButtonElement).disabled).toBe(true);

    finish();
    await screen.findByRole("button", { name: "File it from a document" });
  });

  it("opens the file picker from its button", async () => {
    const input = renderUpload(vi.fn());
    const click = vi.spyOn(input, "click");

    await userEvent.click(
      screen.getByRole("button", { name: "File it from a document" }),
    );

    expect(click).toHaveBeenCalledOnce();
  });

  it("refuses a file its check rejects, without submitting", async () => {
    const action = vi.fn();
    const onRefuse = vi.fn();
    const input = renderUpload(action, () => "Wrong file.", onRefuse);

    await userEvent.upload(input, pdf());

    expect(onRefuse).toHaveBeenLastCalledWith("Wrong file.");
    expect(action).not.toHaveBeenCalled();
    expect(input.value).toBe("");
  });
});
