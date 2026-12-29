// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { TicketsTable } from "@/components/tickets-table";

afterEach(cleanup);

const fail = () => Promise.reject(new Error("GitHub is down"));

describe("TicketsTable", () => {
  it.each([
    ["Sync now", { sync: fail, reconcile: async () => {} }],
    ["Reconcile now", { sync: async () => {}, reconcile: fail }],
  ])(
    "keeps the tickets and the last pull's time when %s fails",
    async (name, reads) => {
      render(
        <TicketsTable
          tickets={[
            {
              id: "acme/desk#1",
              title: "Fix the door",
              state: "open",
              assignee: null,
              team: "operations",
              changes: [],
              labels: [],
              link: "https://github.com/acme/desk/issues/1",
            },
          ]}
          pulledAt="2026-12-08T10:00:00.000Z"
          {...reads}
        />,
      );

      await userEvent.click(screen.getByRole("button", { name }));

      expect(await screen.findByText(/couldn't be read/)).toBeTruthy();
      expect(screen.getByText(/Last pulled Dec 8, 2026/)).toBeTruthy();
      expect(screen.getByRole("link", { name: "Fix the door" })).toBeTruthy();
      expect(screen.getByText("open")).toBeTruthy();
      expect(screen.getByRole("cell", { name: "operations" })).toBeTruthy();
    },
  );
});
