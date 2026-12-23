// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  attachRecording,
  investigateRequest,
} from "@/app/requests/[id]/actions";
import {
  DisabledWhileBusy,
  InvestigateForm,
  InvestigationProblem,
  InvestigationScope,
  RecordingProblem,
} from "@/components/investigation-scope";
import { RecordingQuestion } from "@/components/recording-question";
import { RecordingUpload } from "@/components/recording-upload";
import type { QuestionState } from "@/lib/recording-attachment";
import { TOO_LARGE } from "@/lib/recording-limits";

vi.mock("@/app/requests/[id]/actions", () => ({
  investigateRequest: vi.fn(async () => ({})),
  attachRecording: vi.fn(async () => ({})),
}));

afterEach(cleanup);

function renderPage(ask: () => Promise<QuestionState>) {
  return render(
    <InvestigationScope>
      <DisabledWhileBusy>
        <button>Mark as Done</button>
      </DisabledWhileBusy>
      <InvestigateForm requestId={crypto.randomUUID()} again={false} />
      <RecordingUpload requestId={crypto.randomUUID()} maxBytes={1000} />
      <InvestigationProblem />
      <RecordingProblem />
      <RecordingQuestion ask={ask} inputId="question-1" />
      <RecordingQuestion ask={ask} inputId="question-2" />
    </InvestigationScope>,
  );
}

// Through :disabled, which also counts a disabled fieldset.
function disabled(name: string) {
  return screen.getByRole("button", { name }).matches(":disabled");
}

describe("the request page's actions", () => {
  it("are all disabled while a question is answered, and come back after", async () => {
    let answer: (state: QuestionState) => void = () => {};
    const ask = vi.fn(
      () => new Promise<QuestionState>((resolve) => (answer = resolve)),
    );
    renderPage(ask);
    const [first] = screen.getAllByLabelText("Ask about this recording");

    await userEvent.type(first, "What went wrong?");
    await userEvent.click(screen.getAllByRole("button", { name: "Ask" })[0]);

    await waitFor(() => expect(disabled("Investigate")).toBe(true));
    expect(disabled("Attach recording")).toBe(true);
    expect(disabled("Mark as Done")).toBe(true);
    expect(disabled("Ask")).toBe(true);

    await act(async () => answer({ question: "q", answer: "a (at 0:01)" }));

    await waitFor(() => expect(disabled("Investigate")).toBe(false));
    expect(disabled("Attach recording")).toBe(false);
    expect(screen.getAllByRole("button", { name: "Ask" })).toHaveLength(2);
  });

  it("clears a refused file's notice when an investigation starts", async () => {
    const { container } = renderPage(vi.fn());
    const input =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(
      input,
      new File([new Uint8Array(1001)], "big.mp4", { type: "video/mp4" }),
    );
    expect(screen.getByText(TOO_LARGE)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Investigate" }));

    expect(investigateRequest).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText(TOO_LARGE)).toBeNull());
  });

  const LOST = "Something went wrong. Check your connection and try again.";

  it("stays, saying why, when an investigation can't reach the server", async () => {
    vi.mocked(investigateRequest).mockRejectedValueOnce(new TypeError());
    renderPage(vi.fn());

    await userEvent.click(screen.getByRole("button", { name: "Investigate" }));

    expect(await screen.findByText(LOST)).toBeTruthy();
    expect(disabled("Investigate")).toBe(false);
  });

  it("stays, saying why, when an upload can't reach the server", async () => {
    vi.mocked(attachRecording).mockRejectedValueOnce(new TypeError());
    const { container } = renderPage(vi.fn());
    const input =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;

    await userEvent.upload(
      input,
      new File(["clip"], "clip.mp4", { type: "video/mp4" }),
    );

    expect(await screen.findByText(LOST)).toBeTruthy();
    expect(disabled("Attach recording")).toBe(false);
  });
});
