// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { TicketsTable } from "@/components/tickets-table";

afterEach(cleanup);

describe("TicketsTable", () => {
  it("shows the tickets and keeps the last pull's time when a sync fails", async () => {
    render(
      <TicketsTable
        tickets={[
          {
            id: "acme/desk#1",
            title: "Fix the door",
            state: "open",
            assignee: null,
            team: null,
            labels: [],
            link: "https://github.com/acme/desk/issues/1",
          },
        ]}
        pulledAt="2026-12-08T10:00:00.000Z"
        sync={() => Promise.reject(new Error("GitHub is down"))}
        reconcile={async () => {}}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Sync now" }));

    expect(await screen.findByText(/couldn't be read/)).toBeTruthy();
    expect(screen.getByText(/Last pulled Dec 8, 2026/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Fix the door" })).toBeTruthy();
    expect(screen.getByText("open")).toBeTruthy();
  });
});
