// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { attachRecording } from "@/app/requests/[id]/actions";
import {
  InvestigationScope,
  RecordingProblem,
} from "@/components/investigation-scope";
import { RecordingUpload } from "@/components/recording-upload";
import { TOO_LARGE } from "@/lib/recording-limits";

vi.mock("@/app/requests/[id]/actions", () => ({
  investigateRequest: vi.fn(),
  attachRecording: vi.fn(),
}));

const requestId = crypto.randomUUID();

function renderUpload(maxBytes = 1000) {
  const { container } = render(
    <InvestigationScope>
      <RecordingUpload requestId={requestId} maxBytes={maxBytes} />
      <RecordingProblem />
    </InvestigationScope>,
  );
  return container.querySelector<HTMLInputElement>('input[type="file"]')!;
}

function clip(bytes: number) {
  return new File([new Uint8Array(bytes)], "clip.mp4", { type: "video/mp4" });
}

beforeEach(() => {
  vi.mocked(attachRecording).mockReset();
  vi.mocked(attachRecording).mockResolvedValue({});
});

afterEach(cleanup);

describe("RecordingUpload", () => {
  it("submits the form as soon as a file is chosen", async () => {
    const input = renderUpload();
    const file = clip(10);

    await userEvent.upload(input, file);

    await waitFor(() => expect(attachRecording).toHaveBeenCalledOnce());
    const formData = vi.mocked(attachRecording).mock.calls[0][1];
    expect(formData.get("id")).toBe(requestId);
    // jsdom's FormData can't see a file user-event sets, so check the field it comes from.
    expect(input.name).toBe("recording");
    expect(input.files?.[0]).toBe(file);
  });

  it("opens the file picker from its button", async () => {
    const input = renderUpload();
    const click = vi.spyOn(input, "click");

    await userEvent.click(
      screen.getByRole("button", { name: "Attach recording" }),
    );

    expect(click).toHaveBeenCalledOnce();
  });

  it("refuses a file over the limit without sending it", async () => {
    const input = renderUpload(1000);

    await userEvent.upload(input, clip(1001));

    expect(screen.getByText(TOO_LARGE)).toBeTruthy();
    expect(attachRecording).not.toHaveBeenCalled();
    expect(input.value).toBe("");
  });

  it("clears a refusal when Attach recording is pressed again", async () => {
    const input = renderUpload(1000);
    await userEvent.upload(input, clip(1001));

    await userEvent.click(
      screen.getByRole("button", { name: "Attach recording" }),
    );

    expect(screen.queryByText(TOO_LARGE)).toBeNull();
  });

  it("doesn't bring back an older server sentence once a refusal is cleared", async () => {
    vi.mocked(attachRecording).mockResolvedValue({
      problem: "WorkBot couldn't read this file as a video.",
    });
    const input = renderUpload(1000);
    await userEvent.upload(input, clip(10));
    await screen.findByText("WorkBot couldn't read this file as a video.");

    await userEvent.upload(input, clip(1001));
    await userEvent.click(
      screen.getByRole("button", { name: "Attach recording" }),
    );

    expect(screen.queryByText(TOO_LARGE)).toBeNull();
    expect(
      screen.queryByText("WorkBot couldn't read this file as a video."),
    ).toBeNull();
  });

  it("shows the server's sentence when nothing was saved", async () => {
    vi.mocked(attachRecording).mockResolvedValue({
      problem: "WorkBot couldn't read this file as a video.",
    });
    const input = renderUpload();

    await userEvent.upload(input, clip(10));

    expect(
      await screen.findByText("WorkBot couldn't read this file as a video."),
    ).toBeTruthy();
  });
});
