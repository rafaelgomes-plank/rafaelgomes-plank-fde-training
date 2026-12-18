import { describe, expect, it } from "vitest";

import { BodyTooLargeError, readCapped } from "@/lib/body";

// A body sent in chunks, with no Content-Length.
function chunked(...chunks: number[]) {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const size of chunks) controller.enqueue(new Uint8Array(size));
      controller.close();
    },
  });
  return new Request("http://localhost/", {
    method: "POST",
    body: stream,
    duplex: "half",
  } as RequestInit);
}

describe("readCapped", () => {
  it("gives back a body up to the limit", async () => {
    expect(await readCapped(chunked(3, 4), 7)).toEqual(new Uint8Array(7));
  });

  it("stops reading a chunked body once it passes the limit", async () => {
    await expect(readCapped(chunked(5, 5, 5), 7)).rejects.toThrow(
      BodyTooLargeError,
    );
  });

  it("refuses a body whose Content-Length is over the limit without reading it", async () => {
    const request = new Request("http://localhost/", {
      method: "POST",
      headers: { "content-length": "10" },
      body: "a".repeat(10),
    });

    await expect(readCapped(request, 7)).rejects.toThrow(BodyTooLargeError);
    expect(request.bodyUsed).toBe(false);
  });

  it("gives back an empty body", async () => {
    const request = new Request("http://localhost/", { method: "POST" });
    expect(await readCapped(request, 7)).toEqual(new Uint8Array());
  });
});
