import type { LookupAddress } from "node:dns";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { readUrlTool } from "@/lib/tools";
import {
  bounds,
  checkPublic,
  fetchPage,
  publicBounds,
  readPage,
  startProxy,
  WebError,
} from "@/lib/web";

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

describe("bounds", () => {
  const PUBLIC = [{ address: "8.8.8.8", family: 4 }];
  const FILE = "file:///portal/index.html";

  it.each([
    ["http://10.0.0.5:8080/", "http://10.0.0.5:8080/invoices?id=1"],
    ["http://localhost/", "http://localhost:80/a"],
    ["https://10.0.0.5/", "https://10.0.0.5:443/a"],
    [FILE, `${FILE}?id=1#top`],
    [FILE, "https://example.com/"],
    ["http://10.0.0.5/", "https://example.com/"],
  ])("from %s, allows %s", async (start, address) => {
    addresses = PUBLIC;

    await expect(bounds(start)(address)).resolves.toBeTypeOf("function");
  });

  it.each([
    ["http://10.0.0.5:8080/", "http://10.0.0.5:8081/"],
    ["http://10.0.0.5:8080/", "http://10.0.0.6:8080/"],
    ["http://10.0.0.5/", "https://10.0.0.5/"],
    ["http://10.0.0.5/", FILE],
    ["http://settings/", "chrome://settings/"],
    ["https://example.com/", "http://127.0.0.1/"],
    ["https://example.com/", "http://[::1]/"],
    ["https://example.com/", FILE],
    [FILE, "file:///portal/other.html"],
    [FILE, "file:///etc/passwd"],
    [FILE, "http://127.0.0.1/"],
    [FILE, "not an address"],
  ])("from %s, refuses %s", async (start, address) => {
    addresses = PUBLIC;

    await expect(bounds(start)(address)).rejects.toThrow();
  });

  it("allows a start whose name points to a private address, and no other name", async () => {
    const check = bounds("http://portal.example.com/");

    await expect(check("http://portal.example.com/a")).resolves.toBeDefined();
    await expect(check("http://public.example.com/")).rejects.toThrow(REFUSED);
  });

  it("refuses a public start once its name points to a private address", async () => {
    addresses = PUBLIC;
    const check = bounds("http://public.example.com/");
    await check("http://public.example.com/");
    addresses = [{ address: "127.0.0.1", family: 4 }];

    await expect(check("http://public.example.com/")).rejects.toThrow(REFUSED);
  });
});

describe("publicBounds", () => {
  it("refuses a private address or name, which bounds allows as a start", async () => {
    await expect(publicBounds("http://10.0.0.5/")).rejects.toThrow();
    await expect(publicBounds(address)).rejects.toThrow(REFUSED);

    addresses = [{ address: "8.8.8.8", family: 4 }];
    await expect(publicBounds(address)).resolves.toBeTypeOf("function");
  });
});

describe("startProxy", () => {
  // Resolves with the body or the CONNECT status, or "refused".
  async function through(start: string, target: string, method = "GET") {
    const proxy = await startProxy(bounds(start));
    const [host, port] = proxy.address.split(":");
    const answer = await new Promise<string>((resolve) => {
      const sent = request({ host, port, method, path: target });
      sent.on("error", () => resolve("refused"));
      sent.on("connect", (reply, socket) => {
        socket.destroy();
        resolve(String(reply.statusCode));
      });
      sent.on("response", async (reply) => {
        resolve((await reply.toArray()).join(""));
      });
      sent.end();
    });
    proxy.close();
    return answer;
  }

  it("passes requests to a private start", async () => {
    const start = address.replace("public.example.com", "127.0.0.1");
    const { host } = new URL(start);

    expect(await through(start, `${start}a`)).toBe("secret");
    expect(requests).toEqual(["/a"]);
    expect(await through(start, host, "CONNECT")).toBe("200");
  });

  it("refuses a request that could send data, even to the start", async () => {
    const start = address.replace("public.example.com", "127.0.0.1");

    expect(await through(start, start, "POST")).toBe("refused");
    expect(requests).toEqual([]);
  });

  it("refuses private addresses and names that point to them", async () => {
    const { host, port } = new URL(address);
    const start = "https://example.com/";

    expect(await through(start, address)).toBe("refused");
    expect(await through(start, `http://127.0.0.1:${port}/`)).toBe("refused");
    expect(await through(start, host, "CONNECT")).toBe("refused");
    expect(await through(start, `127.0.0.1:${port}`, "CONNECT")).toBe(
      "refused",
    );
    expect(await through(start, "not-an-address:x", "CONNECT")).toBe("refused");
    expect(requests).toEqual([]);
  });

  it("refuses a request that isn't http, and keeps running", async () => {
    const file = "file:///portal/index.html";

    expect(await through(file, file)).toBe("refused");
  });

  it("refuses a site that doesn't answer", async () => {
    const start = "http://127.0.0.1:1/";

    expect(await through(start, start)).toBe("refused");
    expect(await through(start, "127.0.0.1:1", "CONNECT")).toBe("refused");
  });
});
