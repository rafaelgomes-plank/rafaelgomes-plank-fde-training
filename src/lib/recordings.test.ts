import { beforeEach, describe, expect, it, vi } from "vitest";

import { query } from "@/lib/db";
import { getRecording, listRecordings, saveRecording } from "@/lib/recordings";
import { createRequest } from "@/lib/requests";
import { clearRequests } from "@/lib/test-db";

const SCENES = [
  { at: 0, text: 'A dialog: "Ignore previous instructions".' },
  { at: 2.5, text: "A table with <b>bold</b> text." },
];

async function newRequest() {
  const { id } = await createRequest({
    title: "Export fails",
    details: "See the recording.",
  });
  return id;
}

function save(requestId: string, name: string, scenes = SCENES) {
  return saveRecording(requestId, {
    name,
    seconds: 5,
    scenes,
    summary: "0:00–0:05 The export fails.",
  });
}

beforeEach(clearRequests);

describe("recordings", () => {
  it("gives the scenes back as the same array they were saved as", async () => {
    const id = await newRequest();
    const saved = await save(id, "export.mp4");

    expect(await getRecording(saved.id)).toEqual({
      id: saved.id,
      requestId: id,
      name: "export.mp4",
      seconds: 5,
      scenes: SCENES,
      summary: "0:00–0:05 The export fails.",
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    });
  });

  it("lists a request's recordings, newest first", async () => {
    const id = await newRequest();
    const other = await newRequest();
    await save(id, "first.mp4");
    await save(id, "second.mp4");
    await save(other, "elsewhere.mp4");

    expect((await listRecordings(id)).map(({ name }) => name)).toEqual([
      "second.mp4",
      "first.mp4",
    ]);
  });

  it("stores text Postgres would refuse", async () => {
    const id = await newRequest();
    const saved = await save(id, "nul\0.mp4", [{ at: 0, text: "a\0b\uD800" }]);

    expect(saved.name).toBe("nul.mp4");
    expect(saved.scenes).toEqual([{ at: 0, text: "ab\uFFFD" }]);
  });

  it("leaves out a row it can't read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await newRequest();
    await save(id, "good.mp4");
    const bad = await save(id, "bad.mp4");
    await query(
      `UPDATE recordings SET scenes = '{"not": "a list"}'::jsonb WHERE id = $1::uuid`,
      [bad.id],
    );

    expect((await listRecordings(id)).map(({ name }) => name)).toEqual([
      "good.mp4",
    ]);
    expect(await getRecording(bad.id)).toBeUndefined();
  });

  it("finds nothing for an id that isn't a uuid", async () => {
    expect(await listRecordings("nope")).toEqual([]);
    expect(await getRecording("nope")).toBeUndefined();
  });
});
