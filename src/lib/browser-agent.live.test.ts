import { createSocket } from "node:dgram";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { browse, type Browser, chromeBrowser } from "@/lib/browser-agent";
import { getEnv } from "@/lib/env";
import { languageModel } from "@/lib/models";
import { bounds } from "@/lib/web";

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
  "/popup-redirect": () =>
    `<a style="${BIG}" target="_blank" href="/to-secret">Go</a>`,
  "/scripts": () =>
    `<script>
      fetch("/fetch", { method: "POST", body: "a" });
      navigator.sendBeacon("/beacon", "a");
      new Worker("/shared.js");
      new SharedWorker("/shared.js");
    </script>`,
  "/shared.js": () => `fetch("/from-shared", { method: "POST", body: "a" })`,
  "/form": () => form("/saved"),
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

async function open(path: string) {
  browser = await chromeBrowser(bounds(`${start}${path}`));
  await browser.goto(`${start}${path}`);
  return browser;
}

describe("live browser agent", () => {
  it.skipIf(!getEnv().ANTHROPIC_API_KEY)(
    "reads an invoice's status from a legacy portal with claude-haiku-5-5",
    async () => {
      const result = await browse(
        "What is the status of invoice INV-2042? Answer with the status only.",
        PORTAL,
        languageModel("anthropic", "claude-haiku-5-5"),
        await chromeBrowser(bounds(PORTAL)),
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

  it.each(["link", "popup"])("doesn't follow a private %s", async (path) => {
    const page = await open(`/${path}`);

    expect(await page.click(500, 400)).toEqual([
      `blocked GET ${hidden}${path}`,
    ]);
    expect(reached).toEqual([]);
    expect(page.url()).toBe(`${start}/${path}`);
  });

  it("returns to the window before when a new one can't load", async () => {
    const page = await open("/popup-redirect");

    await expect(page.click(500, 400)).rejects.toThrow("page did not load");
    expect(reached).toEqual([]);
    expect(page.url()).toBe(`${start}/popup-redirect`);
    expect(await page.wait(1)).toEqual([]);
  });

  it.each(["/image", "/sockets"])(
    "doesn't let the page at %s reach a private address",
    async (path) => {
      const page = await open(path);
      await page.wait(3);

      expect(reached).toEqual([]);
    },
  );

  it("blocks a form that sends data, and stays on its page", async () => {
    const page = await open("/form");

    expect(await page.click(500, 400)).toEqual([`blocked POST ${start}/saved`]);
    expect(page.url()).toBe(`${start}/form`);
    expect(posts).toEqual([]);
  });

  it("blocks data sent by scripts, workers and new windows", async () => {
    const page = await open("/scripts");
    await page.wait(2);
    await page.goto(`${start}/form-popup`);
    await page.click(500, 400);

    expect(posts).toEqual([]);
    expect(page.url()).toBe(`${start}/form-popup`);
  });

  it("follows a new window, and returns when it closes", async () => {
    const page = await open("/window");
    await page.click(500, 400);
    expect(page.url()).toBe(`${start}/closes`);

    await page.click(500, 400);
    expect(page.url()).toBe(`${start}/window`);
  });

  it("stays in a working new window when an address doesn't load", async () => {
    const page = await open("/window");
    await page.click(500, 400);

    await expect(page.goto(`${start}/to-secret`)).rejects.toThrow();
    await page.goto(`${start}/closes`);
    await page.click(500, 400);
    expect(page.url()).toBe(`${start}/window`);
  });

  it("dismisses dialogs", async () => {
    const page = await open("/dialog");
    await page.click(500, 400);

    expect(page.url()).toBe(`${start}/after`);
  });
});
