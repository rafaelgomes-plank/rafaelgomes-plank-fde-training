// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InboxRefresh } from "@/components/inbox-refresh";

const refresh = vi.fn();
const router = { refresh };

vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("InboxRefresh", () => {
  it("refreshes every 5 seconds while a document is unfinished", () => {
    render(<InboxRefresh unfinished />);

    vi.advanceTimersByTime(4999);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("never refreshes when every document is finished", () => {
    render(<InboxRefresh unfinished={false} />);

    vi.advanceTimersByTime(60_000);

    expect(refresh).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears its timer once the last document finishes", () => {
    const { rerender } = render(<InboxRefresh unfinished />);

    rerender(<InboxRefresh unfinished={false} />);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears its timer when it leaves the page", () => {
    const { unmount } = render(<InboxRefresh unfinished />);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
