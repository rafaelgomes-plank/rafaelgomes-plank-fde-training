import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import ErrorPage from "@/app/error";
import { renderedLinks } from "@/lib/test-utils";

// Captures onClick, which server rendering drops.
const clicks = vi.hoisted(() => new Map<string, () => void>());

vi.mock("@/components/ui/button", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/components/ui/button")>();
  return {
    ...actual,
    Button: ({ children, onClick, ...props }: ComponentProps<"button">) => {
      const label = renderToStaticMarkup(<>{children}</>).replace(
        /<[^>]*>/g,
        "",
      );
      if (onClick) clicks.set(label, () => onClick({} as never));
      return <button {...props}>{children}</button>;
    },
  };
});

describe("Error page", () => {
  it("shows the title, Try again and a Back to home link to /", () => {
    const markup = renderToStaticMarkup(
      <ErrorPage error={new Error("boom")} retry={() => {}} />,
    );

    expect(markup).toContain("Something went wrong");
    expect(markup).toContain("Try again");
    expect(
      renderedLinks(markup)
        .filter(({ text }) => text === "Back to home")
        .map(({ href }) => href),
    ).toEqual(["/"]);
  });

  it("never shows the error message", () => {
    const markup = renderToStaticMarkup(
      <ErrorPage
        error={new Error("connect ECONNREFUSED db.internal:5432")}
        retry={() => {}}
      />,
    );

    expect(markup).not.toContain("ECONNREFUSED");
  });

  it("calls retry when Try again is clicked", () => {
    const retry = vi.fn();
    renderToStaticMarkup(<ErrorPage error={new Error("boom")} retry={retry} />);

    clicks.get("Try again")?.();

    expect(retry).toHaveBeenCalledOnce();
  });
});
