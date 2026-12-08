import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import AdminSettingsPage, { metadata } from "@/app/admin/settings/page";

// The card reads the running server's config; the page only has to place it.
vi.mock("@/components/deployment-info-card", () => ({
  DeploymentInfoCard: () => <section data-testid="deployment-info" />,
  DeploymentInfoCardSkeleton: () => <section data-testid="skeleton" />,
}));

describe("AdminSettingsPage", () => {
  it("shows the Settings heading and the deployment card inside the admin layout", () => {
    const markup = renderToStaticMarkup(<AdminSettingsPage />);

    expect(metadata.title).toBe("Settings");
    expect(markup).toMatch(/<h1[^>]*>Settings<\/h1>/);
    expect(markup).toContain('data-testid="deployment-info"');
    // The admin layout renders <main>; the page must not add a second one.
    expect(markup).not.toContain("<main");
  });
});
