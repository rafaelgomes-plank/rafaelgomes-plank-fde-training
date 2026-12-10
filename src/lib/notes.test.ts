import { beforeEach, describe, expect, it } from "vitest";

import { listNotes, MAX_STORED_NOTES, saveNote } from "@/lib/notes";
import { addFillerNotes, clearNotes } from "@/lib/test-db";

beforeEach(clearNotes);

describe("saveNote", () => {
  it("stores the note and returns its id", async () => {
    const id = await saveNote("The offsite moved to March 3.");

    const notes = await listNotes();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      id,
      content: "The offsite moved to March 3.",
    });
    expect(Date.parse(notes[0].createdAt)).not.toBeNaN();
  });

  it("takes notes up to the cap", async () => {
    await addFillerNotes(MAX_STORED_NOTES - 1);

    expect(await saveNote("Last one")).toEqual(expect.any(String));
    expect(await listNotes()).toHaveLength(MAX_STORED_NOTES);
  });

  it("refuses a note once the store is full", async () => {
    await addFillerNotes(MAX_STORED_NOTES);

    expect(await saveNote("One too many")).toBeUndefined();
    expect(await listNotes()).toHaveLength(MAX_STORED_NOTES);
  });
});
