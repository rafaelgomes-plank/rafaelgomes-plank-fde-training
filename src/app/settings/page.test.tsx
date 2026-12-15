import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SettingsPage, { metadata } from "@/app/settings/page";
import { remember } from "@/lib/memory";
import { clearMemories } from "@/lib/test-db";
import { visitorId } from "@/lib/visitor";

vi.mock("@/lib/visitor", () => ({ visitorId: vi.fn() }));

const ana = crypto.randomUUID();
const ben = crypto.randomUUID();

async function render() {
  const { prelude } = await prerender(<SettingsPage />);
  return new Response(prelude).text();
}

beforeEach(async () => {
  await clearMemories();
  await remember(ana, [{ kind: "entity", text: "The person is Ana." }]);
  await remember(ben, [{ kind: "entity", text: "The person is Ben." }]);
});

describe("SettingsPage", () => {
  it("shows only the visitor's memories", async () => {
    vi.mocked(visitorId).mockResolvedValue(ana);

    const markup = await render();

    expect(metadata.title).toBe("Settings");
    expect(markup).toContain("The person is Ana.");
    expect(markup).not.toContain("The person is Ben.");
  });

  it("shows no memories without a visitor", async () => {
    vi.mocked(visitorId).mockResolvedValue(undefined);

    const markup = await render();

    expect(markup).toContain("No memories yet");
    expect(markup).not.toContain("The person is");
  });
});
