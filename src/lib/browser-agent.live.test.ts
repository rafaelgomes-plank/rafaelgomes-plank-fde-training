import { createSocket } from "node:dgram";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  type Approve,
  browse,
  type Browser,
  chromeBrowser,
} from "@/lib/browser-agent";
import { getEnv } from "@/lib/env";
import { languageModel } from "@/lib/models";

const PORTAL = pathToFileURL(
  fileURLToPath(new URL("./fixtures/invoice-portal.html", import.meta.url)),
).href;

// Every page's button or link fills the view, so a click anywhere hits it.
const BIG = "position:fixed;inset:0;width:100%;height:100%";

function form(action: string, target = "_self") {
  return `<form method="post" action="${action}" target="${target}"><input type="hidden" name="a" value="1"><button style="${BIG}">Send</button></form>`;
}

let portal: Server;
let secret: Server;
let start: string;
let hidden: string;
let hiddenHost: string;
const udp = createSocket("udp4");
let posts: string[] = [];
let reached: string[] = [];
let browser: Browser | undefined;

const REDIRECTS: Record<string, [number, string]> = {
  "/to-secret": [302, "secret"],
  "/post-307": [307, "/post-308"],
  "/post-308": [308, "/saved"],
  "/post-secret": [307, "secret"],
  "/post-303": [303, "/thanks"],
};

const PAGES: Record<string, () => string> = {
  "/link": () => `<a style="${BIG}" href="${hidden}link">Go</a>`,
  "/popup": () =>
    `<a style="${BIG}" target="_blank" href="${hidden}popup">Go</a>`,
  "/image": () =>
    `<img src="${hidden}image"><iframe src="${hidden}frame"></iframe>`,
  "/sockets": () =>
    `<script>
      new WebSocket("ws://${hiddenHost}/page");
      new WebSocket("ws://" + location.host + "/own");
      new Worker("/worker.js");
      const rtc = new RTCPeerConnection({ iceServers: [{ urls: "stun:127.0.0.1:${udp.address().port}" }] });
      rtc.createDataChannel("a");
      rtc.createOffer().then((offer) => rtc.setLocalDescription(offer));
    </script>`,
  "/worker.js": () => `new WebSocket("ws://${hiddenHost}/worker")`,
  "/shared": () => `<script>new SharedWorker("/shared.js")</script>`,
  "/shared.js": () => `fetch("/from-shared", { method: "POST", body: "a" })`,
  "/form": () => form("/post-303"),
  "/form-307": () => form("/post-307"),
  "/form-secret": () => form("/post-secret"),
  "/form-popup": () => form("/saved", "_blank"),
  "/window": () => `<a style="${BIG}" target="_blank" href="/closes">Go</a>`,
  "/closes": () =>
    `<button style="${BIG}" onclick="window.close()">Close</button>`,
  "/dialog": () =>
    `<button style="${BIG}" onclick="alert(1); document.title = confirm(2); location = '/after'">Go</button>`,
};

async function answer(request: IncomingMessage): Promise<[number, string]> {
  const path = request.url ?? "";
  const body = (await request.toArray()).join("");
  if (request.method !== "GET") posts.push(`${request.method} ${path} ${body}`);
  return REDIRECTS[path] ?? [200, PAGES[path]?.() ?? "ok"];
}

function listen(server: Server) {
  return new Promise<number>((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve((server.address() as AddressInfo).port),
    ),
  );
}

beforeAll(async () => {
  portal = createServer(async (request, response) => {
    const [status, text] = await answer(request);
    const type = request.url?.endsWith(".js") ? "text/javascript" : "text/html";
    const location = text === "secret" ? `${hidden}redirect` : text;
    response.writeHead(status, {
      "content-type": type,
      ...(status !== 200 && { location }),
    });
    response.end(status === 200 ? `<!doctype html>${text}` : "");
  });
  portal.on("upgrade", (_, socket) => {
    reached.push("own socket");
    socket.destroy();
  });
  secret = createServer((_, response) => response.end("secret"));
  secret.on("connection", () => reached.push("secret"));
  udp.on("message", () => reached.push("udp"));
  await new Promise<void>((resolve) => udp.bind(0, "127.0.0.1", resolve));
  start = `http://127.0.0.1:${await listen(portal)}`;
  hiddenHost = `127.0.0.1:${await listen(secret)}`;
  hidden = `http://${hiddenHost}/`;
});

afterEach(async () => {
  await browser?.close();
  browser = undefined;
  posts = [];
  reached = [];
});

afterAll(() => {
  portal.close();
  secret.close();
  udp.close();
});

async function open(path: string, approve?: Approve) {
  browser = await chromeBrowser(`${start}${path}`, approve);
  await browser.goto(`${start}${path}`);
  return browser;
}

const yes = () => vi.fn<Approve>(async () => true);

describe("live browser agent", () => {
  it.skipIf(!getEnv().ANTHROPIC_API_KEY)(
    "reads an invoice's status from a legacy portal with claude-haiku-5-5",
    async () => {
      const result = await browse(
        "What is the status of invoice INV-2042? Answer with the status only.",
        PORTAL,
        languageModel("anthropic", "claude-haiku-5-5"),
        await chromeBrowser(PORTAL),
      );

      expect(result).toMatchObject({ done: true, url: PORTAL });
      expect(result.text).toContain("On hold - awaiting PO match");
    },
  );
});

describe("live chromeBrowser", () => {
  it.each([
    () => hidden,
    () => `${start}/to-secret`,
    () => "file:///etc/hosts",
  ])(
    "doesn't open a private address, a redirect to one or another file: %s",
    async (address) => {
      const page = await open("/");

      await expect(page.goto(address())).rejects.toThrow();
      expect(reached).toEqual([]);
    },
  );

  it.each(["/link", "/popup"])("doesn't follow a private %s", async (path) => {
    const page = await open(path);

    await expect(page.click(500, 400)).rejects.toThrow("page did not load");
    expect(reached).toEqual([]);
  });

  it.each(["/image", "/sockets"])(
    "doesn't let the page at %s reach a private address",
    async (path) => {
      const page = await open(path);
      await page.wait(3);

      expect(reached).toEqual([]);
    },
  );

  it("sends a form once the person approves", async () => {
    const approve = yes();
    const page = await open("/form", approve);

    expect(await page.click(500, 400)).toEqual([]);
    expect(approve.mock.calls).toEqual([["POST", `${start}/post-303`]]);
    expect(posts).toEqual(["POST /post-303 a=1"]);
    expect(page.url()).toBe(`${start}/thanks`);
  });

  it.each([
    ["refuses", async () => false],
    ["isn't there", undefined],
  ])("blocks a form when the person %s", async (_, approve) => {
    const page = await open("/form", approve);

    expect(await page.click(500, 400)).toEqual([
      `blocked POST ${start}/post-303: ${start}/post-303 not approved`,
    ]);
    expect(page.url()).toBe(`${start}/form`);
    expect(posts).toEqual([]);
  });

  it("asks again at each redirect that sends the data on", async () => {
    const approve = yes();
    const page = await open("/form-307", approve);
    await page.click(500, 400);

    expect(approve.mock.calls.map(([, url]) => url)).toEqual([
      `${start}/post-307`,
      `${start}/post-308`,
      `${start}/saved`,
    ]);
    expect(posts).toEqual([
      "POST /post-307 a=1",
      "POST /post-308 a=1",
      "POST /saved a=1",
    ]);
  });

  it("stops at a redirect that the person refuses", async () => {
    const approve = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValue(false);
    const page = await open("/form-307", approve);

    expect(await page.click(500, 400)).toHaveLength(1);
    expect(posts).toEqual(["POST /post-307 a=1"]);
  });

  it("doesn't send data to a private address, even when approved", async () => {
    const page = await open("/form-secret", yes());

    expect(await page.click(500, 400)).toHaveLength(1);
    expect(reached).toEqual([]);
  });

  it("asks for a form that opens a new window, and has no shared workers", async () => {
    const approve = yes();
    const page = await open("/form-popup", approve);
    await page.click(500, 400);
    expect(posts).toEqual(["POST /saved a=1"]);
    expect(page.url()).toBe(`${start}/saved`);

    await page.goto(`${start}/shared`);
    await page.wait(1);
    expect(approve).toHaveBeenCalledOnce();
    expect(posts).toHaveLength(1);
  });

  it("follows a new window, and returns when it closes", async () => {
    const page = await open("/window");
    await page.click(500, 400);
    expect(page.url()).toBe(`${start}/closes`);

    await page.click(500, 400);
    expect(page.url()).toBe(`${start}/window`);
  });

  it("dismisses dialogs", async () => {
    const page = await open("/dialog");
    await page.click(500, 400);

    expect(page.url()).toBe(`${start}/after`);
  });
});
