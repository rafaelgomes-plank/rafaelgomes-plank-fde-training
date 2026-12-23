// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReviewButtons } from "@/components/review-buttons";

afterEach(cleanup);

describe("ReviewButtons", () => {
  it("brings both buttons back with a sentence when the review fails", async () => {
    const review = vi.fn().mockRejectedValue(new Error("send failed"));
    render(<ReviewButtons id="1" review={review} />);

    await userEvent.click(screen.getByRole("button", { name: "Approve" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Your review wasn't sent. Try again.",
    );
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
    expect(review).toHaveBeenCalledWith("1", "approved");
  });
});
