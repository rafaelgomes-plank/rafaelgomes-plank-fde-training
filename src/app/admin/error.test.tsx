import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import AdminError from "@/app/admin/error";

// Captures onClick, which server rendering drops.
const clicks = vi.hoisted(() => [] as (() => void)[]);

vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onClick }: ComponentProps<"button">) => {
    if (onClick) clicks.push(() => onClick({} as never));
    return <button>{children}</button>;
  },
}));

describe("Admin error page", () => {
  it("shows a message and Try again, with no main of its own", () => {
    const markup = renderToStaticMarkup(
      <AdminError error={new Error("boom")} retry={() => {}} />,
    );

    expect(markup).toContain("Something went wrong");
    expect(markup).toContain("Try again");
    expect(markup).not.toContain("<main");
    expect(markup).not.toContain("boom");
  });

  it("calls retry when Try again is clicked", () => {
    const retry = vi.fn();
    clicks.length = 0;
    renderToStaticMarkup(
      <AdminError error={new Error("boom")} retry={retry} />,
    );

    clicks[0]?.();

    expect(retry).toHaveBeenCalledOnce();
  });
});
