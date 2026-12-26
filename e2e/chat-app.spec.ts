/**
 * MCP Apps in a real browser: they must be able to talk to the page the way
 * the standard says, and must not be able to reach it, or the network, in any
 * other way. Plain markup from a model has to work, too.
 */
import { createServer } from "node:http";

import { expect, test, type Page } from "@playwright/test";

import { nextFrame, PX } from "./helpers";

// Type-only: brings in the `window.__chat` declaration.
import type {} from "./fixture/chat";

interface Options {
  height?: number;
  csp?: object;
  toolInput?: Record<string, unknown>;
  toolResult?: Record<string, unknown>;
  at?: number;
}

/** What any MCP App does to talk to its host, without the SDK. */
const RPC = `<script>
  let nextId = 0;
  const waiting = {}, notes = [];
  const request = (method, params = {}) => new Promise((resolve, reject) => {
    waiting[++nextId] = { resolve, reject };
    parent.postMessage({ jsonrpc: "2.0", id: nextId, method, params }, "*");
  });
  const notify = (method, params = {}) => parent.postMessage({ jsonrpc: "2.0", method, params }, "*");
  addEventListener("message", ({ data, source }) => {
    if (source !== parent) return;
    if (data.method) return void notes.push(data);
    const call = waiting[data.id];
    delete waiting[data.id];
    if (data.error) call.reject(data.error); else call.resolve(data.result);
  });
  const connect = async () => {
    const result = await request("ui/initialize", {
      protocolVersion: "2026-01-26", appInfo: { name: "t", version: "1" }, appCapabilities: {},
    });
    notify("ui/notifications/initialized");
    return result;
  };
  const say = (text) => request("ui/message", { role: "user", content: [{ type: "text", text }] });
</script>`;

/** Open the page with one app in it; returns the document it runs in. */
async function open(page: Page, html: string, { at = 59, ...part }: Options = {}) {
  await page.addInitScript((value) => {
    if (window === window.top) window.__app = value;
  }, { html, ...part });
  await page.goto(`/chat.html?kind=app&at=${at}`);
  await expect(page.locator(".row").first()).toBeVisible();
  if (at !== 59) await scrollTo(page, at);
  await expect(content(page).locator("body")).toBeAttached();
  await settle(page);

  return content(page);
}

const frame = (page: Page) => page.locator(".svl-app iframe");
const content = (page: Page) => page.frameLocator(".svl-app iframe").frameLocator("iframe");
const actions = (page: Page) => page.evaluate(() => window.__chat!.actions);
const atBottom = (page: Page) =>
  page.evaluate(() => window.__chat!.list.getScrollLocation().isAtBottom);

/** Messages between the frames take a few tasks, which no single event marks. */
async function settle(page: Page) {
  await page.waitForTimeout(150);
  await nextFrame(page);
}

const scrollTo = async (page: Page, index: number) => {
  await page.evaluate(
    (location) => window.__chat!.list.scrollToItem(location),
    { index, align: "start" as const },
  );
  await settle(page);
};

const boxOf = async (page: Page) => (await frame(page).boundingBox())!;

const POLL = `${RPC}
  <style>button { padding: 8px 16px } .result { height: 120px }</style>
  <h3>Which route?</h3>
  <button onclick="vote('Ridge')">Ridge</button>
  <button onclick="vote('Valley')">Valley</button>
  <div id="out"></div>
  <script>
    async function vote(route) {
      await say(route);
      document.getElementById("out").innerHTML = '<div class="result">Thanks</div>';
    }
  </script>`;

test("a generated poll works without a renderer and stays under the pointer when it grows", async ({ page }) => {
  const doc = await open(page, POLL, { height: 150 });
  expect(await atBottom(page)).toBe(true);
  const before = await boxOf(page);

  await doc.getByRole("button", { name: "Valley" }).click();
  await expect(doc.getByText("Thanks")).toBeVisible();
  await settle(page);

  expect(await actions(page)).toEqual([
    {
      type: "app",
      messageId: "m59",
      partId: "app",
      method: "ui/message",
      params: { role: "user", content: [{ type: "text", text: "Valley" }] },
      userActive: true,
    },
  ]);
  const after = await boxOf(page);
  expect(after.height - before.height).toBeGreaterThanOrEqual(119);
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(PX);
});

test("the shortest message a model can write gets through without a handshake", async ({ page }) => {
  const doc = await open(page, `<button onclick="parent.postMessage({ jsonrpc: '2.0', id: 1, method: 'ui/message', params: { role: 'user', content: [{ type: 'text', text: 'hi' }] } }, '*')">Hi</button>`);
  await doc.getByRole("button").click();
  await expect.poll(async () => (await actions(page)).length).toBe(1);
});

test("a failed message is shown, and the app hears of it", async ({ page }) => {
  const doc = await open(page, `${RPC}
    <button onclick="say('fail').catch((error) => { this.textContent = error.message })">Go</button>`);
  await doc.getByRole("button").click();
  await expect(doc.getByRole("button")).toHaveText("refused");
  await expect(page.getByText("That didn't go through. Try again")).toBeVisible();
});

test("the handshake, tool data and tool calls follow the standard", async ({ page }) => {
  const doc = await open(
    page,
    `${RPC}<pre></pre><script>
      (async () => {
        const out = {};
        out.hello = await connect();
        out.ping = await request("ping");
        out.mode = await request("ui/request-display-mode", { mode: "fullscreen" });
        out.tool = await request("tools/call", { name: "refresh", arguments: {} });
        out.unknown = await request("resources/read", { uri: "x" }).catch((error) => error.code);
        out.state = await request("ui/set-view-state", { state: [1] }).catch((error) => error.code);
        out.notes = notes;
        document.querySelector("pre").textContent = JSON.stringify(out);
      })();
    </script>`,
    { toolInput: { city: "Kyoto" }, toolResult: { content: [], structuredContent: { nights: 3 } } },
  );
  await expect(doc.locator("pre")).not.toBeEmpty();
  const out = JSON.parse((await doc.locator("pre").textContent())!);

  expect(out.hello).toMatchObject({
    protocolVersion: "2026-01-26",
    hostCapabilities: { openLinks: {}, serverTools: {}, viewState: { maxBytes: 65536 } },
    hostContext: { displayMode: "inline", locale: "en", viewState: null },
  });
  expect(out.hello.hostContext.containerDimensions.width).toBeGreaterThan(300);
  expect(out).toMatchObject({
    ping: {},
    mode: { mode: "inline" },
    tool: { content: [{ type: "text", text: "ran refresh" }] },
    unknown: -32601,
    state: -32602,
  });
  expect(out.notes).toEqual([
    { jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: { city: "Kyoto" } } },
    {
      jsonrpc: "2.0",
      method: "ui/notifications/tool-result",
      params: { content: [], structuredContent: { nights: 3 } },
    },
  ]);
  // Tool calls may come on the app's own account; the page is told so.
  expect((await actions(page))[0]).toMatchObject({ method: "tools/call", userActive: false });
});

test("an app that reports its own size is taken at its word", async ({ page }) => {
  await open(page, `${RPC}<div style="height: 900px"></div><script>
    connect().then(() => notify("ui/notifications/size-changed", { width: 300, height: 333 }));
  </script>`);
  await expect.poll(async () => (await boxOf(page)).height).toBe(333);
  await page.waitForTimeout(200);
  expect((await boxOf(page)).height).toBe(333);
});

test("the frame takes the height of its content, and the list stays at the bottom", async ({ page }) => {
  await open(page, `<style>body { margin: 0 }</style><div style="height: 431.5px">Tall</div>`);
  expect((await boxOf(page)).height).toBe(432);
  expect(await atBottom(page)).toBe(true);
  // Nothing left to scroll inside.
  const inner = await content(page).locator("html").evaluate((root) => root.scrollHeight - innerHeight);
  expect(inner).toBe(0);
});

for (const [name, html, most] of [
  ["100vh and padding", "<style>body { min-height: 100vh; padding: 20px }</style>Text", 310],
  ["several screens", "<style>div { height: 100vh }</style><div>One</div><div>Two</div>", 510],
  ["percentages", "<style>html, body { height: 100% }</style>Text", 270],
  // Like a chart that redraws itself to fill its container.
  ["redrawing on resize", "<style>body { min-height: 100vh; padding: 20px }</style><p></p><script>onresize = () => { document.querySelector('p').textContent = innerHeight }</script>", 510],
] as const) {
  test(`content sized by its viewport does not grow forever (${name})`, async ({ page }) => {
    await open(page, html);
    await page.waitForTimeout(400);
    const { height } = await boxOf(page);
    await page.waitForTimeout(300);
    expect((await boxOf(page)).height).toBe(height);
    expect(height).toBeLessThan(most);
  });
}

test("images that load one after the other are followed to the end", async ({ page }) => {
  const image = (height: number) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="${height}"/>`)}`;
  await open(page, `<style>body { margin: 0 } img { display: block }</style>
    <script>
      let left = 8;
      const next = () => {
        if (left-- === 0) return;
        const image = Object.assign(new Image(), { src: ${JSON.stringify(image(300))}, onload: () => setTimeout(next, 7) });
        document.body.append(image);
      };
      addEventListener("DOMContentLoaded", next);
    </script>`);
  await expect.poll(async () => (await boxOf(page)).height).toBe(2400);
  expect(await atBottom(page)).toBe(true);
});

test("what the reader did survives scrolling away, and nothing is sent twice", async ({ page }) => {
  const doc = await open(page, `${RPC}
    <label>Nights <input type="range" min="1" max="9" value="1" id="n"></label> <output id="sum"></output>
    <label>Note <textarea></textarea></label>
    <label>Hut <select onchange="say(this.value)"><option>Lake<option>Saddle</select></label>
    <button>-</button><div style="height: 200px"></div>
    <script>
      const show = () => { sum.textContent = n.value * 30 + " EUR" };
      n.addEventListener("input", show); show();
      const button = document.querySelector("button");
      connect().then(({ hostContext }) => {
        let count = hostContext.viewState?.count ?? 0;
        const paint = () => { button.textContent = "Clicked " + count };
        button.onclick = () => { request("ui/set-view-state", { state: { count: ++count } }); paint() };
        paint();
      });
    </script>`, { at: 30 });
  await doc.getByLabel("Nights").fill("4");
  await doc.getByLabel("Note").fill("</script> & \"quotes\"");
  await doc.getByLabel("Hut").focus();
  await doc.getByLabel("Hut").selectOption("Saddle");
  await doc.getByRole("button").click();
  await doc.getByRole("button").click();
  await settle(page);
  const messages = async () =>
    (await actions(page)).filter((action) => action.type === "app" && action.method === "ui/message");
  expect(await messages()).toHaveLength(1);
  const { height } = await boxOf(page);

  await scrollTo(page, 0);
  await expect(frame(page)).toHaveCount(0);
  await scrollTo(page, 30);

  await expect(doc.getByRole("button")).toHaveText("Clicked 2");
  await expect(doc.getByLabel("Nights")).toHaveValue("4");
  await expect(doc.getByText("120 EUR")).toBeVisible();
  await expect(doc.getByLabel("Note")).toHaveValue("</script> & \"quotes\"");
  await expect(doc.getByLabel("Hut")).toHaveValue("Saddle");
  await settle(page);
  expect(await messages()).toHaveLength(1);
  expect((await boxOf(page)).height).toBe(height);
});

test("scrolling nearby and streaming do not reload the content", async ({ page }) => {
  const doc = await open(page, `<b></b><div style="height: 400px"></div><script>document.querySelector("b").textContent = Math.random()</script>`, { at: 30 });
  const id = await doc.locator("b").textContent();
  await page.mouse.move(400, 300);
  for (const delta of [120, 120, -200, -150, 90]) {
    await page.mouse.wheel(0, delta);
    await settle(page);
  }
  await page.evaluate(() => window.__chat!.stream());
  await settle(page);
  expect(await doc.locator("b").textContent()).toBe(id);
});

test("the wheel scrolls the list also over the content", async ({ page }) => {
  await open(page, `<div style="height: 200px">Chart</div>`, { at: 30 });
  const before = await boxOf(page);
  await page.mouse.move(before.x + 100, before.y + 100);
  await page.mouse.wheel(0, -120);
  await settle(page);
  expect((await boxOf(page)).y - before.y).toBeGreaterThan(100);
});

test("an app cannot take the focus or speak for the reader", async ({ page }) => {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    addEventListener("DOMContentLoaded", () => {
      const timer = setInterval(() => {
        const composer = document.querySelector<HTMLElement>(".composer");
        if (composer) {
          composer.focus();
          clearInterval(timer);
        }
      });
    });
  });
  const doc = await open(page, `${RPC}
    <input autofocus><p>waiting</p>
    <script>
      const field = document.querySelector("input"), out = document.querySelector("p");
      setTimeout(() => {
        field.focus();
        say("pay").catch(() => { out.textContent = "refused" });
      }, 50);
    </script>`);
  await expect(doc.getByText("refused")).toBeVisible();
  await expect(page.getByLabel("Composer")).toBeFocused();
  expect(await actions(page)).toEqual([]);

  // Once the reader is in there, the content may move the focus.
  await doc.getByText("refused").click();
  await doc.locator("input").evaluate((input) => (input as HTMLElement).focus());
  await expect(doc.locator("input")).toBeFocused();
});

test("links open in a new tab, and in-page links stay in place", async ({ page, context }) => {
  await context.route("https://example.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "opened" }));
  const doc = await open(page, `
    <a href="#">Nothing</a> <a href="#end">Down</a> <a href="https://example.test/a">Out</a>
    <a href="data:text/html,x">Bad</a><p id="end">End</p>`);
  for (const name of ["Nothing", "Down", "Bad"]) {
    await doc.getByRole("link", { name }).click();
  }
  await settle(page);
  await expect(doc.getByText("End")).toBeVisible();
  expect(context.pages()).toHaveLength(1);

  const [tab] = await Promise.all([
    context.waitForEvent("page"),
    doc.getByRole("link", { name: "Out" }).click(),
  ]);
  await tab.waitForURL("https://example.test/a");
  expect(await tab.evaluate(() => window.opener)).toBeNull();
});

test.describe("isolation", () => {
  /** A real server: requests from sandboxed frames do not all pass `route`. */
  async function outside() {
    const hits: string[] = [];
    const server = createServer((request, response) => {
      hits.push(request.url!);
      response.setHeader("content-type", "text/javascript");
      response.setHeader("access-control-allow-origin", "*");
      response.end("window.loaded = true");
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const { port } = server.address() as { port: number };

    return { hits, origin: `http://localhost:${port}`, close: () => server.close() };
  }

  for (const [name, attack] of Object.entries({
    "navigating itself": "location.href = url",
    "replacing itself": "location.replace(url)",
    "a meta refresh": `document.head.insertAdjacentHTML("beforeend", '<meta http-equiv="refresh" content="0;url=' + url + '">')`,
    "navigating its parent": "parent.location.href = url",
    "navigating the page": "top.location.href = url",
    "a nested frame": `document.body.append(Object.assign(document.createElement("iframe"), { src: url }))`,
    "an image": "new Image().src = url",
    "a request": "fetch(url)",
    "a beacon": "navigator.sendBeacon(url)",
    "a script": `document.body.append(Object.assign(document.createElement("script"), { src: url }))`,
    "a form": `const form = Object.assign(document.createElement("form"), { action: url }); document.body.append(form); HTMLFormElement.prototype.submit.call(form)`,
    "a popup": "window.open(url)",
    "a socket": "new WebSocket(url.replace('http', 'ws'))",
  })) {
    test(`nothing leaves through ${name}`, async ({ page }) => {
      const { hits, origin, close } = await outside();
      await open(page, `<p>ready</p><script>const url = "${origin}/leak"; document.querySelector("p").textContent = "ran"; setTimeout(() => { ${attack} }, 30)</script>`);
      const url = page.url();
      await page.waitForTimeout(400);
      expect(hits).toEqual([]);
      expect(page.url()).toBe(url);
      expect(page.context().pages()).toHaveLength(1);
      close();
    });
  }

  test("the page, its storage and its cookies are out of reach", async ({ page }) => {
    await page.context().addCookies([{ name: "session", value: "secret", url: "http://localhost:5183" }]);
    const doc = await open(page, `
      <ul></ul><script>
        const attempts = {
          dom: () => top.document.title, parent: () => parent.document.title,
          storage: () => localStorage.length,
          // Some browsers throw, others give an empty string.
          cookie: () => { if (!document.cookie) throw new DOMException("", "SecurityError") },
        };
        for (const name in attempts) {
          const item = document.createElement("li");
          try { attempts[name](); item.textContent = name + " reachable" } catch (e) { item.textContent = name + " " + e.name }
          document.querySelector("ul").append(item);
        }
      </script>`);
    await expect(doc.locator("li")).toHaveText([
      "dom SecurityError", "parent SecurityError", "storage SecurityError", "cookie SecurityError",
    ]);
  });

  test("origins the app declares are let in, unless the page refuses them", async ({ page }) => {
    const { hits, origin, close } = await outside();
    const doc = await open(
      page,
      `<script src="${origin}/chart.js"></script><p></p><script>document.querySelector("p").textContent = "loaded " + window.loaded</script>`,
      { csp: { resourceDomains: [origin, "https://a.test; script-src *"] } },
    );
    await expect(doc.getByText("loaded true")).toBeVisible();
    expect(hits.length).toBeLessThanOrEqual(2); // StrictMode mounts twice.
    close();
  });
});
