import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { RecordingsSection } from "@/components/recordings-section";
import type { Recording } from "@/lib/recordings";

vi.mock("@/app/requests/[id]/actions", () => ({
  investigateRequest: vi.fn(),
  attachRecording: vi.fn(),
  askAboutRecording: vi.fn(),
}));

const requestId = crypto.randomUUID();

function recording(name: string, createdAt: string): Recording {
  return {
    id: crypto.randomUUID(),
    requestId,
    name,
    seconds: 5,
    scenes: [{ at: 0, text: "A login form." }],
    summary: "0:00–0:02 A login form.\n0:02–0:05 The password expires.",
    createdAt,
  };
}

function render(recordings: Recording[]) {
  return renderToStaticMarkup(
    <RecordingsSection
      requestId={requestId}
      recordings={recordings}
      maxBytes={1000}
    />,
  );
}

describe("RecordingsSection", () => {
  it("says there are no recordings yet, and offers to attach one", () => {
    const markup = render([]);

    expect(markup).toContain("No recordings yet.");
    expect(markup).toContain(">Attach recording</button>");
    expect(markup).toContain('accept="video/*"');
  });

  it("lists each recording with its name, length, read time, timeline and question box", () => {
    const markup = render([
      recording("login <b>.mp4", "2026-12-18T15:30:00.000Z"),
      recording("older.mp4", "2026-12-17T09:00:00.000Z"),
    ]);

    expect(markup).not.toContain("No recordings yet.");
    expect(markup).toContain("login &lt;b&gt;.mp4");
    expect(markup).toContain("0:05 · read");
    expect(markup).toContain("Dec 18, 2026, 3:30 PM UTC");
    expect(markup).toContain(
      '<li class="wrap-anywhere">0:00–0:02 A login form.</li>',
    );
    expect(markup).toContain("0:02–0:05 The password expires.");
    expect(markup.match(/Ask about this recording/g)).toHaveLength(2);
    expect(markup.indexOf("login &lt;b&gt;.mp4")).toBeLessThan(
      markup.indexOf("older.mp4"),
    );
  });
});
