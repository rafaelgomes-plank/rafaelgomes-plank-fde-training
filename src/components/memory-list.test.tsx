// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetAllMemories, forgetMemory } from "@/app/settings/actions";
import { MemoryList } from "@/components/memory-list";
import type { Memory } from "@/lib/memory";

vi.mock("@/app/settings/actions", () => ({
  forgetMemory: vi.fn(),
  forgetAllMemories: vi.fn(),
}));

const memory = (kind: Memory["kind"], text: string): Memory => ({
  id: crypto.randomUUID(),
  kind,
  text,
  createdAt: "2026-12-14T00:00:00.000Z",
});

const finance = memory("entity", "The person works in finance.");
const bullets = memory("preference", "The person likes bullets.");

beforeEach(() => {
  vi.mocked(forgetMemory).mockReset();
  vi.mocked(forgetAllMemories).mockReset();
});

afterEach(cleanup);

describe("MemoryList", () => {
  it("groups the memories by kind and leaves out empty groups", () => {
    render(<MemoryList memories={[finance, bullets]} />);

    expect(
      screen.getAllByRole("heading").map(({ textContent }) => textContent),
    ).toEqual(["Preferences", "Teams, systems and people"]);
    const [preferences] = screen.getAllByRole("list");
    expect(within(preferences).getByText(bullets.text)).toBeTruthy();
    expect(within(preferences).queryByText(finance.text)).toBeNull();
  });

  it("shows a message and no buttons without memories", () => {
    render(<MemoryList memories={[]} />);

    expect(screen.getByText("No memories yet")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("forgets one memory right away", async () => {
    render(<MemoryList memories={[finance, bullets]} />);

    await userEvent.click(
      screen.getByRole("button", { name: `Forget: ${finance.text}` }),
    );

    expect(forgetMemory).toHaveBeenCalledOnce();
    const [data] = vi.mocked(forgetMemory).mock.calls[0];
    expect(data.get("id")).toBe(finance.id);
  });

  it("asks before it forgets everything", async () => {
    render(<MemoryList memories={[finance]} />);
    const open = () =>
      userEvent.click(screen.getByRole("button", { name: "Forget all" }));
    const dialog = () => within(screen.getByRole("alertdialog"));

    await open();
    await userEvent.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(forgetAllMemories).not.toHaveBeenCalled();

    await open();
    await userEvent.click(dialog().getByRole("button", { name: "Forget all" }));
    expect(forgetAllMemories).toHaveBeenCalledOnce();
  });
});
