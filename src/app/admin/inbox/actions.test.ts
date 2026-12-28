import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  review,
  runReminders,
  uploadDocuments,
} from "@/app/admin/inbox/actions";
import { inngest } from "@/inngest/client";
import { remindersRequested } from "@/inngest/events";
import {
  START_FAILED,
  TOO_MANY_FILES,
  WRONG_TYPE,
} from "@/lib/document-limits";
import { discard, listInbox, receive, updateItem } from "@/lib/inbox";
import { clearInbox } from "@/lib/test-db";

vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  refresh: vi.fn(),
}));

vi.mock("@/inngest/client", () => ({ inngest: { send: vi.fn() } }));

vi.mock("@/lib/inbox", async (importOriginal) => {
  const inbox = await importOriginal<typeof import("@/lib/inbox")>();
  return { ...inbox, discard: vi.fn(inbox.discard) };
});

const png = (name: string) =>
  new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });

function batch(files: File[]) {
  const form = new FormData();
  for (const file of files) form.append("documents", file);
  return form;
}

beforeEach(async () => {
  await clearInbox();
  vi.mocked(inngest.send).mockReset();
});

describe("uploadDocuments", () => {
  it.each([
    [
      "11 files",
      Array.from({ length: 11 }, (_, i) => png(`scan-${i}.png`)),
      TOO_MANY_FILES,
    ],
    [
      "a file of the wrong type",
      [
        png("scan.png"),
        new File(["GIF89a"], "logo.gif", { type: "image/gif" }),
      ],
      `logo.gif: ${WRONG_TYPE}`,
    ],
  ])("refuses %s, storing and starting nothing", async (_, files, problem) => {
    const state = await uploadDocuments({}, batch(files));

    expect(state).toEqual({ problem });
    expect(await listInbox()).toEqual([]);
    expect(inngest.send).not.toHaveBeenCalled();
  });

  it.each([
    ["an error", new Error("connect db.internal:5432"), "Error"],
    ["a string", "connect db.internal:5432", "unknown"],
    ["null", null, "unknown"],
  ])(
    "undoes the upload when starting its runs throws %s",
    async (_, thrown, label) => {
      vi.mocked(inngest.send).mockRejectedValue(thrown);
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      const state = await uploadDocuments(
        {},
        batch([png("a.png"), png("b.png")]),
      );

      expect(state).toEqual({ problem: START_FAILED });
      expect(inngest.send).toHaveBeenCalledOnce();
      expect(await listInbox()).toEqual([]);
      expect(log.mock.calls).toEqual([[`Uploading documents: ${label}`]]);
    },
  );

  it("shows the problem when the undo fails too", async () => {
    vi.mocked(inngest.send).mockRejectedValue(null);
    vi.mocked(discard).mockRejectedValueOnce(null);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const state = await uploadDocuments({}, batch([png("a.png")]));

    expect(state).toEqual({ problem: START_FAILED });
    expect(log.mock.calls).toEqual([
      ["Uploading documents: unknown"],
      ["Undoing the upload: unknown"],
    ]);
  });
});

describe("review", () => {
  it("sends only for a document that is waiting for one", async () => {
    const { id } = await receive({
      data: new Uint8Array([137, 80, 78, 71]),
      name: "scan.png",
      mediaType: "image/png",
    });

    await review(id, "approved");
    expect(inngest.send).not.toHaveBeenCalled();

    await updateItem(id, { status: "awaiting_review" });
    await review(id, "approved");

    expect(inngest.send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: { id, decision: "approved" } }),
    );
  });
});

describe("runReminders", () => {
  it("asks for the reminders to run", async () => {
    await runReminders();

    expect(inngest.send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: remindersRequested.name }),
    );
  });
});
