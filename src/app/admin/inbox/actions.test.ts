import { beforeEach, describe, expect, it, vi } from "vitest";

import { uploadDocuments } from "@/app/admin/inbox/actions";
import { inngest } from "@/inngest/client";
import {
  START_FAILED,
  TOO_MANY_FILES,
  WRONG_TYPE,
} from "@/lib/document-limits";
import { listInbox } from "@/lib/inbox";
import { clearInbox } from "@/lib/test-db";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));

vi.mock("@/inngest/client", () => ({ inngest: { send: vi.fn() } }));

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

  it("undoes the upload when its runs can't be started", async () => {
    vi.mocked(inngest.send).mockRejectedValue(new Error("engine down"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const state = await uploadDocuments(
      {},
      batch([png("a.png"), png("b.png")]),
    );

    expect(state).toEqual({ problem: START_FAILED });
    expect(inngest.send).toHaveBeenCalledOnce();
    expect(await listInbox()).toEqual([]);
  });
});
