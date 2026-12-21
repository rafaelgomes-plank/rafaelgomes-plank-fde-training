import { beforeEach, describe, expect, it } from "vitest";

import { WRONG_TYPE } from "@/lib/document-limits";
import {
  failItem,
  fileOf,
  fileRequest,
  getItem,
  InboxInputError,
  InboxItemMissingError,
  listInbox,
  receive,
  updateItem,
} from "@/lib/inbox";
import { listNotifications, notify } from "@/lib/notify";
import { RequestStoreFullError } from "@/lib/request-errors";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import { listRequests, MAX_STORED_REQUESTS } from "@/lib/requests";
import { addFillerRequests, clearInbox, clearRequests } from "@/lib/test-db";

const PNG = new Uint8Array([137, 80, 78, 71, 0, 1, 2]);
const REQUEST = {
  title: "Invoice 1043 from Acme",
  details: "Total: 1200 USD.",
  team: RequestTeam.Finance,
  priority: RequestPriority.Normal,
};

function receivePng() {
  return receive({ data: PNG, name: "scan.png", mediaType: "image/png" });
}

beforeEach(async () => {
  await clearInbox();
  await clearRequests();
});

describe("receive", () => {
  it("keeps the bytes and lists the row as received", async () => {
    const item = await receivePng();

    expect(item).toMatchObject({
      name: "scan.png",
      mediaType: "image/png",
      status: "received",
      kind: null,
      requestId: null,
      waitingSince: null,
    });
    expect(await fileOf(item.id)).toEqual({
      data: PNG,
      name: "scan.png",
      mediaType: "image/png",
    });
    expect(await listInbox()).toEqual([item]);
  });

  it("refuses a file WorkBot can't read", async () => {
    await expect(
      receive({ data: PNG, name: "notes.txt", mediaType: "text/plain" }),
    ).rejects.toThrow(new InboxInputError(WRONG_TYPE));
    expect(await listInbox()).toEqual([]);
  });
});

describe("updateItem", () => {
  it("starts the wait when the row awaits review", async () => {
    const { id } = await receivePng();

    const item = await updateItem(id, { status: "awaiting_review" });

    expect(item.waitingSince).toEqual(expect.any(String));
    expect(await fileOf(id)).toBeDefined();
  });

  it.each(["stored", "rejected", "expired", "failed"] as const)(
    "clears the bytes once the row is %s",
    async (status) => {
      const { id } = await receivePng();

      await updateItem(id, { status });

      expect(await fileOf(id)).toBeUndefined();
      expect((await getItem(id))?.status).toBe(status);
    },
  );

  it("throws for a row that isn't there", async () => {
    await expect(
      updateItem("00000000-0000-4000-8000-000000000000", { kind: "invoice" }),
    ).rejects.toThrow(InboxItemMissingError);
    await expect(updateItem("nope", {})).rejects.toThrow(InboxItemMissingError);
  });
});

describe("fileRequest", () => {
  it("files one request however many times it runs", async () => {
    const { id } = await receivePng();

    const first = await fileRequest(id, REQUEST);
    const second = await fileRequest(id, REQUEST);

    expect(second).toEqual(first);
    expect(await listRequests()).toEqual([first]);
    expect((await getItem(id))?.requestId).toBe(first.id);
  });

  it("throws when the store is full, and links nothing", async () => {
    const { id } = await receivePng();
    await addFillerRequests(MAX_STORED_REQUESTS);

    await expect(fileRequest(id, REQUEST)).rejects.toThrow(
      RequestStoreFullError,
    );
    expect((await getItem(id))?.requestId).toBeNull();
  });

  it("throws for a row that isn't there", async () => {
    await expect(
      fileRequest("00000000-0000-4000-8000-000000000000", REQUEST),
    ).rejects.toThrow(InboxItemMissingError);
    expect(await listRequests()).toEqual([]);
  });
});

describe("failItem", () => {
  it("marks the row failed with its error and clears the bytes", async () => {
    const { id } = await receivePng();

    await failItem(id, "The model is down");

    expect(await getItem(id)).toMatchObject({
      status: "failed",
      error: "The model is down",
    });
    expect(await fileOf(id)).toBeUndefined();
  });

  it("leaves a row that already ended as it is", async () => {
    const { id } = await receivePng();
    await updateItem(id, { status: "stored" });

    await failItem(id, "Notifying failed");

    expect(await getItem(id)).toMatchObject({ status: "stored", error: null });
  });
});

describe("notify", () => {
  it("keeps each message in the outbox, newest first", async () => {
    const first = await notify("finance", "Check it.", "/admin/inbox");
    const second = await notify("uploader", "Filed.", null);

    expect(await listNotifications()).toEqual([second, first]);
    expect(first).toMatchObject({
      recipient: "finance",
      message: "Check it.",
      link: "/admin/inbox",
    });
  });
});
