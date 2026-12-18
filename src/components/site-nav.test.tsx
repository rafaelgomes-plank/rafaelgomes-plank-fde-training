// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SiteNav } from "@/components/site-nav";

const LABELS = [
  "Chat",
  "Voice",
  "Dashboards",
  "Requests",
  "Policies",
  "Settings",
  "Admin",
];

vi.mock("next/navigation", () => ({ usePathname: () => "/requests/42" }));

// jsdom can't follow links.
vi.mock("next/link", () => ({
  default: (props: React.ComponentProps<"a">) => (
    <a
      {...props}
      onClick={(event) => {
        event.preventDefault();
        props.onClick?.(event);
      }}
    />
  ),
}));

afterEach(cleanup);

describe("SiteNav", () => {
  it("opens the links in a menu and closes it after one is picked", async () => {
    render(<SiteNav />);
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(menu.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(menu);

    const panel = screen.getAllByRole("navigation")[1];
    const links = within(panel).getAllByRole("link");
    expect(links.map(({ textContent }) => textContent)).toEqual(LABELS);

    await userEvent.click(links[1]);
    expect(screen.getByRole("button", { name: "Menu" })).toBeTruthy();
  });

  it("marks the current page, also from a page under it", () => {
    render(<SiteNav />);
    const current = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map(({ textContent }) => textContent)).toEqual(["Requests"]);
  });
});
