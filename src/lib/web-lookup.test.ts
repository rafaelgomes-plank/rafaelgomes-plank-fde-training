import type { LookupAddress } from "node:dns";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { readUrlTool } from "@/lib/tools";
import { checkPublic, fetchPage, readPage, WebError } from "@/lib/web";

// What every name points to, so a test needs no DNS.
let addresses: LookupAddress[] = [];

vi.mock("node:dns", async (original) => {
  const dns = await original<typeof import("node:dns")>();
  const lookup = (
    _name: string,
    _options: unknown,
    callback: (error: null, found: LookupAddress[]) => void,
  ) => callback(null, addresses);
  return { ...dns, default: { ...dns, lookup }, lookup };
});

const requests: string[] = [];
let server: Server;
let address: string;

beforeAll(async () => {
  server = createServer((request, response) => {
    requests.push(request.url ?? "");
    response.end("secret");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  address = `http://public.example.com:${port}/`;
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  requests.length = 0;
  addresses = [{ address: "127.0.0.1", family: 4 }];
});

const REFUSED = "public.example.com is a private or internal address";

it.each([
  ["fetchPage", () => fetchPage(address)],
  ["readPage", () => readPage(address)],
  ["checkPublic", () => checkPublic(address)],
])("%s refuses a public name that points to this machine", async (_, read) => {
  await expect(read()).rejects.toThrow(new WebError(REFUSED));
  expect(requests).toEqual([]);
});

it("read_url refuses it too", async () => {
  expect(await readUrlTool.run({ url: address })).toEqual({
    ok: false,
    error: REFUSED,
  });
  expect(requests).toEqual([]);
});

it.each(["10.0.0.5", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fd00::1"])(
  "refuses a name that points to %s",
  async (ip) => {
    addresses = [{ address: ip, family: ip.includes(":") ? 6 : 4 }];

    await expect(fetchPage(address)).rejects.toThrow(REFUSED);
  },
);

it("refuses a name that points to a public and a private address", async () => {
  addresses = [
    { address: "8.8.8.8", family: 4 },
    { address: "127.0.0.1", family: 4 },
  ];

  await expect(fetchPage(address)).rejects.toThrow(REFUSED);
  expect(requests).toEqual([]);
});

it("checkPublic allows a name that points to a public address", async () => {
  addresses = [{ address: "8.8.8.8", family: 4 }];

  expect((await checkPublic("https://example.com/a")).href).toBe(
    "https://example.com/a",
  );
});
