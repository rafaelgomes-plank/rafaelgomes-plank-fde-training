// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RecordingQuestion } from "@/components/recording-question";

vi.mock("@/app/requests/[id]/actions", () => ({
  investigateRequest: vi.fn(),
  attachRecording: vi.fn(),
}));

afterEach(cleanup);

async function askWith(
  reply:
    Awaited<ReturnType<Parameters<typeof RecordingQuestion>[0]["ask"]>> | Error,
) {
  const ask = vi.fn<Parameters<typeof RecordingQuestion>[0]["ask"]>(
    async () => {
      if (reply instanceof Error) throw reply;
      return reply;
    },
  );
  render(<RecordingQuestion ask={ask} inputId="question-1" />);
  await userEvent.type(
    screen.getByLabelText("Ask about this recording"),
    "What went wrong?",
  );
  await userEvent.click(screen.getByRole("button", { name: "Ask" }));
  return ask;
}

describe("RecordingQuestion", () => {
  it("shows the answer and its time under the box", async () => {
    const ask = await askWith({
      question: "What went wrong?",
      answer: "The password expired. (at 0:02)",
    });

    expect(
      await screen.findByText("The password expired. (at 0:02)"),
    ).toBeTruthy();
    expect(ask.mock.calls[0][1].get("question")).toBe("What went wrong?");
  });

  it("shows why there is no answer", async () => {
    await askWith({
      question: "What went wrong?",
      problem: "WorkBot couldn't answer. Try again later.",
    });

    expect(
      await screen.findByText("WorkBot couldn't answer. Try again later."),
    ).toBeTruthy();
  });

  it("keeps the question in the box when its answer fails", async () => {
    await askWith({ problem: "WorkBot couldn't answer. Try again later." });

    await screen.findByText("WorkBot couldn't answer. Try again later.");
    expect(
      screen.getByLabelText<HTMLInputElement>("Ask about this recording").value,
    ).toBe("What went wrong?");
  });

  it("says so when the question can't reach the server", async () => {
    await askWith(new Error("Failed to fetch"));

    expect(
      await screen.findByText(
        "Something went wrong. Check your connection and try again.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText<HTMLInputElement>("Ask about this recording").value,
    ).toBe("What went wrong?");
  });

  it("requires a question of up to 500 characters", () => {
    render(<RecordingQuestion ask={vi.fn()} inputId="question-1" />);
    const box = screen.getByLabelText<HTMLInputElement>(
      "Ask about this recording",
    );

    expect(box.required).toBe(true);
    expect(box.maxLength).toBe(500);
  });
});
