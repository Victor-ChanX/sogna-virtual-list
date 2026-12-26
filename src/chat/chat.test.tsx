import { act, StrictMode } from "react";
import type { ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ChatContentProvider,
  MessageContent,
  useChatAction,
  usePartState,
  zhLabels,
} from ".";
import type {
  ChatContentProviderProps,
  ChatPartBase,
  ElicitationPart,
  PartRendererProps,
  ResourcePart,
} from ".";
import { singleImageBox } from "./parts/ImageGroup";
import { cellText, tableToText } from "./parts/TablePart";
import { formatBytes, opensInTab, safeUrl } from "./url";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const render = (element: ReactElement) => act(() => root.render(element));

const show = (
  parts: unknown[],
  props: Partial<ChatContentProviderProps> = {},
  visible = true,
) =>
  render(
    <StrictMode>
      <ChatContentProvider {...props}>
        {visible ? <MessageContent messageId="m1" parts={parts as ChatPartBase[]} /> : null}
      </ChatContentProvider>
    </StrictMode>,
  );

const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  host.querySelector<T>(selector)!;
const button = (text: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent!.includes(text))!;
const click = (element: Element) =>
  act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("safeUrl", () => {
  it.each([
    ["https://a.test/x.png", "image"],
    ["/relative.png", "image"],
    ["blob:https://a.test/1", "image"],
    ["data:image/png;base64,AAAA", "image"],
    ["mailto:a@b.test", "link"],
  ] as const)("accepts %s as %s", (url, use) => {
    expect(safeUrl(url, use)).toBe(url);
  });

  it.each([
    ["javascript:alert(1)", "link"],
    ["java\nscript:alert(1)", "link"],
    ["  JavaScript:alert(1)", "link"],
    ["data:text/html,<script>1</script>", "link"],
    ["data:text/html,<script>1</script>", "image"],
    ["data:image/svg+xml,<svg/>", "link"],
    ["file:///etc/passwd", "link"],
    ["", "link"],
    [42, "link"],
  ] as const)("rejects %s as %s", (url, use) => {
    expect(safeUrl(url, use)).toBeNull();
  });
});

describe("files", () => {
  it("opens only types that cannot run scripts in the page's origin", () => {
    expect(opensInTab({ name: "a.pdf" })).toBe(true);
    expect(opensInTab({ name: "a", mimeType: "text/plain; charset=utf-8" })).toBe(true);
    expect(opensInTab({ name: "a.html" })).toBe(false);
    expect(opensInTab({ name: "a.pdf", mimeType: "text/html" })).toBe(false);
    expect(opensInTab({ name: "a.svg", mimeType: "image/svg+xml" })).toBe(false);
    expect(opensInTab({ name: "a.docx" })).toBe(false);
  });

  it("formats sizes", () => {
    expect([0, 999, 1000, 2_400_000, 123_456_789].map(formatBytes)).toEqual([
      "0 B", "999 B", "1 KB", "2.4 MB", "123 MB",
    ]);
  });

  it("links to a PDF in a new tab and downloads other types", () => {
    show([
      { type: "resource_link", name: "route.pdf", uri: "https://a.test/r", size: 2_400_000 },
      // As MCP servers send it: the name is an identifier, the title a label.
      { type: "resource_link", name: "plan", title: "The plan", uri: "https://a.test/files/plan.docx?v=2" },
    ]);
    const [pdf, doc] = [...host.querySelectorAll("a")];

    expect(pdf!.target).toBe("_blank");
    expect(pdf!.rel).toContain("noopener");
    expect(pdf!.hasAttribute("download")).toBe(false);
    expect(pdf!.textContent).toContain("PDF · 2.4 MB");
    expect(doc!.download).toBe("plan.docx");
    expect(doc!.textContent).toContain("The plan");
    expect(doc!.textContent).toContain("DOCX");
  });

  it("does not link to an unsafe URL", () => {
    show([{ type: "resource_link", name: "x.pdf", uri: "javascript:alert(1)" }]);

    expect(host.querySelector("a, button")).toBeNull();
    expect(host.textContent).toContain("x.pdf");
  });

  it("opens the tab within the click and points it at the fresh URL", async () => {
    const replace = vi.fn();
    const tab = { opener: window, location: { replace }, close: vi.fn() };
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    let answer!: (url: string) => void;
    show([{ type: "resource_link", name: "x.pdf", uri: "https://a.test/old" }], {
      resolveUrl: () => new Promise((resolve) => (answer = resolve)),
    });

    await click($("button"));
    expect(open).toHaveBeenCalledOnce();
    expect(tab.opener).toBeNull();
    expect(replace).not.toHaveBeenCalled();

    await act(async () => answer("https://a.test/fresh"));
    expect(replace).toHaveBeenCalledWith("https://a.test/fresh");
  });

  it("closes the tab and says so when no fresh URL can be had", async () => {
    const tab = { opener: null, location: { replace: vi.fn() }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    show([{ type: "resource_link", name: "x.pdf", uri: "file:///x.pdf" }], {
      resolveUrl: () => Promise.reject(new Error("gone")),
    });
    await click($("button"));

    expect(tab.close).toHaveBeenCalled();
    expect(host.textContent).toContain("Couldn't open the file");
  });

  it("reports retry and remove for a failed upload", async () => {
    const onAction = vi.fn();
    show([{ type: "resource_link", id: "f", name: "x.pdf", uri: "", upload: { status: "failed" } }], { onAction });
    await click(button("Retry"));
    await click(button("Remove"));

    expect(onAction.mock.calls.map(([action]) => action)).toEqual([
      { type: "retry-upload", messageId: "m1", partId: "f" },
      { type: "remove-upload", messageId: "m1", partId: "f" },
    ]);
  });
});

describe("embedded resources", () => {
  it("opens or saves the content they carry", async () => {
    const create = vi.fn((_blob: Blob) => "blob:https://a.test/1");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(`${this.download} ${this.href}`);
    });
    show([
      { type: "resource", resource: { uri: "file:///out/r%C3%A9sum%C3%A9.csv", mimeType: "text/csv", text: "a,b" } },
      { type: "resource", resource: { uri: "x://page.html", mimeType: "text/html", blob: btoa("<b>") } },
    ]);
    const [csv, html] = [...host.querySelectorAll("button")];
    expect(csv!.textContent).toContain("résumé.csv");
    expect(csv!.textContent).toContain("3 B");
    await click(csv!);
    await click(html!);

    // HTML would run in the page's origin if it was opened.
    expect(saved).toEqual(["résumé.csv blob:https://a.test/1", "page.html blob:https://a.test/1"]);
    expect(create.mock.calls.map(([blob]) => [blob.type, blob.size])).toEqual([["text/csv", 3], ["text/html", 3]]);
  });
});

describe("images", () => {
  const image = (n: number) => ({
    type: "resource_link", id: `i${n}`, name: `i${n}`, mimeType: "image/png", uri: `/i${n}.png`, width: 800, height: 600,
  });

  it("shows every way MCP sends an image", () => {
    show([
      { type: "image", data: "AAAA", mimeType: "image/png" },
      { type: "resource", resource: { uri: "x://1", mimeType: "image/webp", blob: "BBBB" } },
      { type: "resource_link", name: "photo", uri: "https://a.test/p.jpg" },
      // Data that is not an image does not become one.
      { type: "image", data: "CCCC", mimeType: "text/html" },
    ]);
    expect([...host.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual([
      "data:image/png;base64,AAAA", "data:image/webp;base64,BBBB", "https://a.test/p.jpg",
    ]);
    expect(host.querySelectorAll(".svl-note")).toHaveLength(1);
  });

  it("asks for a URL when the address means nothing to a browser", async () => {
    const part = { ...image(1), uri: "file:///tmp/a.png" };
    const resolveUrl = vi.fn().mockResolvedValue("https://a.test/a.png");
    show([part], { resolveUrl });
    await act(async () => {});
    expect(resolveUrl).toHaveBeenCalledWith(part);
    expect($<HTMLImageElement>("img").getAttribute("src")).toBe("https://a.test/a.png");
  });

  it("reserves the image's box before it loads", () => {
    const box = (width?: number, height?: number) =>
      singleImageBox({ width, height });

    expect(box(800, 600)).toMatchObject({ width: 320, aspectRatio: String(4 / 3) });
    expect(box(300, 600)).toMatchObject({ width: 160, aspectRatio: "0.5" });
    expect(box(100, 100)).toMatchObject({ width: 100 });
    expect(box()).toMatchObject({ width: 320, aspectRatio: "4 / 3" });
    expect(box(0, NaN)).toMatchObject({ aspectRatio: "4 / 3" });
    expect(box(10_000, 10)).toMatchObject({ width: 320, aspectRatio: "3" });
  });

  it("groups neighbouring images and counts the ones without a tile", () => {
    show([1, 2, 3, 4, 5, 6].map(image));

    expect(host.querySelectorAll(".svl-images img")).toHaveLength(4);
    expect($(".svl-image-more").textContent).toBe("+2");
  });

  it("opens the viewer, pages through every image of the message, and closes", async () => {
    show([image(1), { type: "text", text: "and" }, image(2)]);
    const second = host.querySelectorAll<HTMLElement>(".svl-image-button")[1]!;
    second.focus();
    await click(second);
    const src = () => $<HTMLImageElement>("dialog img").getAttribute("src");
    const key = (name: string) =>
      act(async () => {
        $("dialog").dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
      });

    expect(src()).toBe("/i2.png");
    expect($("dialog").textContent).toContain("2 / 2");
    await key("ArrowRight");
    expect(src()).toBe("/i1.png");
    await key("Escape");
    expect(host.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(second);
  });

  it("asks for a fresh URL once, then offers a retry", async () => {
    const resolveUrl = vi.fn().mockResolvedValue("/fresh.png");
    show([image(1)], { resolveUrl });
    const fail = () => act(async () => void $("img").dispatchEvent(new Event("error")));

    await fail();
    expect(resolveUrl).toHaveBeenCalledOnce();
    expect($<HTMLImageElement>("img").getAttribute("src")).toBe("/fresh.png");
    await fail();
    expect(resolveUrl).toHaveBeenCalledOnce();
    expect(host.textContent).toContain("Image didn't load");
    await click($("button"));
    expect(host.querySelector("img")).not.toBeNull();
  });

  it("applies allowUrl on top of the protocol check", () => {
    show([image(1), { type: "text", text: "-" }, { ...image(2), uri: "https://evil.test/?q=secret" }], {
      allowUrl: (url) => url.startsWith("/"),
    });

    expect([...host.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual(["/i1.png"]);
  });
});

describe("tables", () => {
  const table = {
    type: "table" as const,
    columns: [{ key: "a", label: "A" }, { key: "b", label: "B" }],
    rows: Array.from({ length: 12 }, (_, i) => ({ a: i, b: `row ${i}` })),
  };

  it("shows a preview and remembers that it was expanded", async () => {
    show([table]);
    expect(host.querySelectorAll("tbody tr")).toHaveLength(8);
    await click(button("Show all 12 rows"));
    expect(host.querySelectorAll("tbody tr")).toHaveLength(12);

    show([table], {}, false);
    show([table]);
    expect(host.querySelectorAll("tbody tr")).toHaveLength(12);
  });

  it("turns cells into text", () => {
    expect([null, undefined, 0, false, { x: 1 }].map(cellText)).toEqual(["", "", "0", "false", '{"x":1}']);
    expect(
      tableToText({ ...table, rows: [{ a: "one\ttwo", b: "three\nfour" }] }),
    ).toBe("A\tB\none two\tthree four");
  });
});

describe("cards", () => {
  const card = {
    type: "card",
    id: "c",
    title: "Lake hut",
    once: true,
    buttons: [
      { id: "pick", label: "Pick", value: { hut: 7 } },
      { id: "bad", label: "Bad link", url: "javascript:alert(1)" },
      { id: "map", label: "Map", url: "https://a.test/map" },
    ],
  };

  it("reports a button, stays busy until it is handled, and locks", async () => {
    let finish!: () => void;
    const onAction = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    show([card], { onAction });
    await click(button("Pick"));

    expect(onAction).toHaveBeenCalledWith({
      type: "button", messageId: "m1", partId: "c", buttonId: "pick", value: { hut: 7 },
    });
    expect(button("Pick").disabled).toBe(true);

    // Scrolled away while the request runs, and back after it finished.
    show([card], { onAction }, false);
    await act(async () => finish());
    show([card], { onAction });
    expect(button("Pick").textContent).toContain("✓");
    await click(button("Pick"));
    expect(onAction).toHaveBeenCalledOnce();
  });

  it("lets the reader try again after a failure", async () => {
    const onAction = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    show([card], { onAction });
    await click(button("Pick"));
    expect(host.textContent).toContain("didn't go through");
    await click(button("Pick"));
    expect(host.textContent).not.toContain("didn't go through");
    expect(onAction).toHaveBeenCalledTimes(2);
  });

  it("offers only links that pass the check", () => {
    show([card]);
    expect([...host.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Map"]);
    expect(host.textContent).not.toContain("Bad link");
  });
});

describe("elicitation", () => {
  const form: ElicitationPart = {
    type: "elicitation",
    id: "f",
    message: "Who is coming?",
    requestedSchema: {
      type: "object",
      properties: {
        guest: { type: "string", title: "Guest", maxLength: 10 },
        count: { type: "integer", title: "Count", minimum: 1, maximum: 4, default: 2 },
        mail: { type: "string", format: "email" },
        site: { type: "string", format: "uri" },
        day: { type: "string", format: "date-time" },
        room: { type: "string", enum: ["a", "b"], enumNames: ["Attic", "Barn"] },
        meals: {
          type: "array",
          maxItems: 1,
          items: { anyOf: [{ const: "b", title: "Breakfast" }, { const: "d", title: "Dinner" }] },
        },
        late: { type: "boolean", title: "Late arrival" },
      },
      required: ["guest"],
    },
  };
  const input = (name: string) => $<HTMLInputElement>(`input[name="${name}"]`);
  const errors = () => [...host.querySelectorAll(".svl-field .svl-error")].map((e) => e.textContent);

  it("checks the fields, focuses the first wrong one, and does not answer", async () => {
    const onAction = vi.fn();
    show([form], { onAction });
    await type(input("count"), "9");
    await type(input("mail"), "nope");
    await type(input("site"), "nope");
    await click($("input[value=b][type=checkbox]"));
    await click($("input[value=d]"));
    await click(button("Submit"));

    expect(onAction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input("guest"));
    expect(errors()).toEqual([
      "Fill in this field", "Enter 4 or less", "Enter an email address",
      "Enter a full address, starting with https://", "Choose at most 1",
    ]);
    await type(input("count"), "1.5");
    await type(input("guest"), "Bartholomew");
    await click(button("Submit"));
    expect(errors().slice(0, 2)).toEqual(["Enter at most 10 characters", "Enter a whole number"]);
  });

  it("answers once with typed content and turns read-only", async () => {
    const onAction = vi.fn();
    show([form], { onAction });
    await type(input("guest"), " Lin ");
    await type(input("day"), "2026-12-25T10:00");
    await click($("input[value=b][type=radio]"));
    await click($("input[value=d]"));
    await click(button("Submit"));

    expect(onAction).toHaveBeenCalledExactlyOnceWith({
      type: "elicitation", messageId: "m1", partId: "f",
      result: {
        action: "accept",
        content: {
          guest: "Lin", count: 2, day: new Date("2026-12-25T10:00").toISOString(),
          room: "b", meals: ["d"], late: false,
        },
      },
    });
    expect($<HTMLFieldSetElement>("fieldset").disabled).toBe(true);
    expect(host.textContent).toContain("Submitted");
    expect(host.querySelector("button")).toBeNull();
    // The answer is shown the way it was entered.
    expect(input("day").value).toBe("2026-12-25T10:00");
  });

  it("can be declined without filling anything in", async () => {
    const onAction = vi.fn();
    show([form], { onAction });
    await click(button("Decline"));
    expect(onAction.mock.calls[0]![0].result).toEqual({ action: "decline" });
    expect(host.textContent).toContain("Declined");
    expect(host.querySelector("button")).toBeNull();
  });

  it("keeps a draft while the row is unmounted", async () => {
    show([form]);
    await type(input("guest"), "Lin");
    show([form], {}, false);
    show([form]);
    expect(input("guest").value).toBe("Lin");
    expect(input("count").value).toBe("2");
  });

  it("keeps the answers when sending them fails", async () => {
    show([form], { onAction: () => Promise.reject(new Error("offline")) });
    await type(input("guest"), "Lin");
    await click(button("Submit"));
    expect(host.textContent).toContain("Couldn't submit");
    expect(input("guest").value).toBe("Lin");
    expect($<HTMLFieldSetElement>("fieldset").disabled).toBe(false);
  });

  it("shows a question from history with its answer, read-only", () => {
    show([{ ...form, result: { action: "accept", content: { guest: "Lin", count: 3, meals: ["b"] } } }]);
    expect(input("guest").value).toBe("Lin");
    expect(input("count").value).toBe("3");
    expect($<HTMLInputElement>("input[value=b][type=checkbox]").checked).toBe(true);
    expect($<HTMLFieldSetElement>("fieldset").disabled).toBe(true);
    show([{ ...form, result: { action: "cancel" } }]);
    expect(host.textContent).toContain("Cancelled");
  });

  it("asks before opening a page, showing the whole address", async () => {
    const onAction = vi.fn();
    const url = "https://pay.test/start?id=1";
    show([{ type: "elicitation", mode: "url", message: "Pay the deposit", url }], { onAction });
    const link = $<HTMLAnchorElement>("a");
    expect(host.textContent).toContain(url);
    expect(link.textContent).toBe("Open pay.test");
    expect(link.rel).toContain("noopener");
    await click(link);
    expect(onAction.mock.calls[0]![0].result).toEqual({ action: "accept" });

    show([{ type: "elicitation", mode: "url", message: "Pay", url: "javascript:alert(1)" }]);
    expect(host.querySelector("a")).toBeNull();
  });

  it("does not show half a form for a schema it cannot read", () => {
    const show1 = (property: unknown) =>
      show([{ ...form, requestedSchema: { type: "object", properties: { a: property } } }]);
    for (const property of [
      { type: "object", properties: {} }, { type: "array", items: { type: "string" } },
      { type: "string", enum: [1, 2] }, "text", null,
    ]) {
      show1(property);
      expect(host.querySelectorAll(".svl-note")).toHaveLength(1);
    }
  });
});

describe("MCP Apps", () => {
  const app = (text: string, ui: object = {}, extra: object = {}): ResourcePart => ({
    type: "resource",
    id: "h",
    title: "Chart",
    height: 180,
    resource: { uri: "ui://s/chart", mimeType: "text/html;profile=mcp-app", text, _meta: { ui } },
    ...extra,
  });
  const frame = () => $<HTMLIFrameElement>("iframe");
  const parse = () => new DOMParser().parseFromString(frame().srcdoc, "text/html");
  const policy = () => parse().querySelector("meta[http-equiv]")!.getAttribute("content")!;
  const content = () => parse().querySelector("iframe")!.getAttribute("srcdoc")!;
  /** What the app would send; jsdom does not run the frame. */
  const receive = (message: object, source: unknown = frame().contentWindow) =>
    act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { jsonrpc: "2.0", ...message },
          source: source as Window,
        }),
      );
    });

  it("runs in a sandbox that keeps it apart from the page", () => {
    show([app("<p>Hi</p>")]);
    expect(frame().getAttribute("sandbox")).toBe("allow-scripts allow-forms");
    expect(frame().title).toBe("Chart");
    expect(frame().style.height).toBe("180px");
    expect(policy()).toMatch(/^default-src 'none'; object-src 'none'; script-src 'unsafe-inline' ;/);
    expect(policy()).toContain("connect-src 'none'; frame-src 'none'; base-uri 'none'");
    expect(content()).toMatch(/<p>Hi<\/p>$/);
  });

  it("cannot break out of the attribute it is embedded in", () => {
    const hostile = `"></iframe><script>parent.x = 1</script><iframe srcdoc="&quot;&amp;`;
    show([app(hostile)]);
    // The one script is the library's own.
    expect(parse().querySelectorAll("script")).toHaveLength(1);
    expect(parse().querySelectorAll("iframe")).toHaveLength(1);
    expect(content().endsWith(hostile)).toBe(true);
  });

  it("has helper scripts that are valid and do not end early", () => {
    show([app("")]);
    const [, helper] = /^<script>([\s\S]*?)<\/script>/.exec(content())!;
    for (const script of [helper!, parse().querySelector("script")!.textContent!]) {
      expect(() => new Function(script)).not.toThrow();
      expect(script).not.toContain("<!--");
    }
  });

  it("allows declared origins, but nothing that would widen the policy", () => {
    const csp = {
      resourceDomains: ["https://cdn.test", "https://*.img.test", "https://a.test; script-src *", "*", "https://*", "'unsafe-eval'", 5],
      connectDomains: ["wss://live.test", "https://no.test"],
      frameDomains: "https://x.test",
    };
    show([app("", { csp })], { allowUrl: (url, use) => use === "app" && url !== "https://no.test" });
    expect(policy()).toContain("script-src 'unsafe-inline' https://cdn.test https://*.img.test;");
    expect(policy()).toContain("connect-src wss://live.test; frame-src 'none';");
  });

  it("does not reload when the page re-renders with equal data", () => {
    const load = vi.spyOn(HTMLIFrameElement.prototype, "srcdoc", "set");
    show([app("x", { csp: { resourceDomains: ["https://cdn.test"] } })], { allowUrl: () => true });
    const loads = load.mock.calls.length;
    show([app("x", { csp: { resourceDomains: ["https://cdn.test"] } })], { allowUrl: () => true });
    expect(load).toHaveBeenCalledTimes(loads);
  });

  it("listens to its own app only", async () => {
    const onAction = vi.fn();
    show([app("x")], { onAction });
    for (const source of [window, null]) {
      await receive({ id: 1, method: "tools/call", params: { name: "a" } }, source);
    }
    expect(onAction).not.toHaveBeenCalled();
    await receive({ id: 1, method: "tools/call", params: { name: "a" } });
    expect(onAction).toHaveBeenCalledExactlyOnceWith({
      type: "app", messageId: "m1", partId: "h", method: "tools/call", params: { name: "a" }, userActive: false,
    });
  });

  it("answers with what onAction returns, and with errors the app can tell apart", async () => {
    const onAction = vi.fn((action) => {
      if (action.params.name === "bad") throw new Error("no such tool");

      return action.params.name === "ok" ? { content: [] } : undefined;
    });
    show([app("x")], { onAction });
    const answers: unknown[] = [];
    vi.spyOn(frame().contentWindow!, "postMessage").mockImplementation((message: unknown) => {
      answers.push(message);
    });
    await receive({ id: 1, method: "tools/call", params: { name: "ok" } });
    await receive({ id: 2, method: "tools/call", params: { name: "bad" } });
    await receive({ id: 3, method: "tools/call", params: { name: "other" } });
    // Not while the reader is elsewhere.
    await receive({ id: 4, method: "ui/message", params: {} });
    await receive({ id: 5, method: "ui/open-link", params: { url: "https://a.test" } });

    expect(answers).toMatchObject([
      { id: 1, result: { content: [] } },
      { id: 2, error: { code: -32000, message: "no such tool" } },
      { id: 3, error: { code: -32601 } },
      { id: 4, error: { code: -32000 } },
      { id: 5, error: { code: -32000 } },
    ]);
  });

  it("hands saved state back, and tells the app about results and theme changes once", async () => {
    const part = app("x", {}, { viewState: { tab: 1 }, toolInput: { a: 1 } });
    const answers: { id?: number; method?: string; params?: object; result?: { hostContext: object } }[] = [];
    const listen = () =>
      vi.spyOn(frame().contentWindow!, "postMessage").mockImplementation((message) => void answers.push(message));
    show([part], { appHost: { hostContext: { theme: "light" } } });
    listen();
    await receive({ id: 1, method: "ui/initialize" });
    expect(answers.pop()!.result!.hostContext).toMatchObject({ theme: "light", viewState: { tab: 1 } });
    await receive({ method: "ui/notifications/initialized" });
    await receive({ id: 2, method: "ui/set-view-state", params: { state: { tab: 2 } } });
    const done = { ...part, toolResult: { content: [] } };
    show([done], { appHost: { hostContext: { theme: "dark" } } });
    show([done], { appHost: { hostContext: { theme: "dark" } } });
    expect(answers.map(({ method, id, params }) => [method ?? id, params])).toEqual([
      ["ui/notifications/tool-input", { arguments: { a: 1 } }],
      [2, undefined],
      ["ui/notifications/host-context-changed", { theme: "dark" }],
      ["ui/notifications/tool-result", { content: [] }],
    ]);

    show([done], {}, false);
    show([done]);
    answers.length = 0;
    listen();
    await receive({ id: 1, method: "ui/initialize" });
    expect(answers[0]!.result!.hostContext).toMatchObject({ viewState: { tab: 2 } });
  });

  it("reserves a height for bad or missing ones, and takes markup as base64", () => {
    for (const height of [undefined, -5, "tall", null]) {
      show([app("x", {}, { height })]);
      expect(frame().style.height).toBe("240px");
    }
    const bytes = new TextEncoder().encode("<p>你好</p>");
    show([app("", {}, { resource: { uri: "ui://a", mimeType: "text/html; profile=mcp-app", blob: btoa(String.fromCharCode(...bytes)) } })]);
    expect(content()).toMatch(/<p>你好<\/p>$/);
    show([app("x", {}, { pending: true })]);
    expect(frame()).toBeNull();
    expect(host.textContent).toBe("Loading…");
  });
});

describe("messages", () => {
  it("survives malformed parts and still shows the good ones", () => {
    show([
      null,
      "loose string",
      { type: "table", columns: "nope", rows: [] },
      { type: "elicitation", message: "?", requestedSchema: { properties: { a: { type: "set" } } } },
      { type: "resource", resource: { uri: "ui://a" } },
      { type: "resource_link", name: 5 },
      { type: "card" },
      { type: "chart", data: [] },
      { type: "constructor" },
      { type: "text", text: "still here" },
    ]);

    expect(host.querySelectorAll(".svl-note")).toHaveLength(7);
    expect(host.textContent).toContain("still here");
  });

  it("leaves out what is only meant for the model", () => {
    show([
      { type: "text", text: "raw data", annotations: { audience: ["assistant"] } },
      { type: "text", text: "for you", annotations: { audience: ["user", "assistant"] } },
    ]);
    expect(host.textContent).toBe("for you");
  });

  it("contains a renderer that throws and recovers with the next version", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Chart = ({ part }: PartRendererProps<ChatPartBase & { data?: number[] }>) => (
      <b>{part.data!.length} points</b>
    );
    const renderers = { chart: Chart };
    show([{ type: "chart" }, { type: "text", text: "after" }], { renderers });
    expect(host.textContent).toBe("This content couldn't be shownafter");
    show([{ type: "chart", data: [1, 2] }, { type: "text", text: "after" }], { renderers });
    expect(host.textContent).toBe("2 pointsafter");
  });

  it("gives custom renderers actions and lasting state", async () => {
    const onAction = vi.fn();
    const Poll = () => {
      const [votes, setVotes] = usePartState("votes", 0);
      const act = useChatAction();

      return (
        <button type="button" onClick={() => { setVotes((n) => n + 1); void act("vote", votes); }}>
          votes {votes}
        </button>
      );
    };
    const props = { onAction, renderers: { poll: Poll } };
    show([{ type: "poll", id: "p" }], props);
    await click(button("votes"));
    show([{ type: "poll", id: "p" }], props, false);
    show([{ type: "poll", id: "p" }], props);

    expect(host.textContent).toBe("votes 1");
    expect(onAction).toHaveBeenCalledWith({ type: "custom", name: "vote", value: 0, messageId: "m1", partId: "p" });
  });

  it("keeps parts with a repeated id apart", async () => {
    const form = {
      type: "elicitation", id: "x", message: "?",
      requestedSchema: { type: "object", properties: { a: { type: "string" } } },
    };
    show([form, form]);
    const [first, second] = [...host.querySelectorAll<HTMLInputElement>("input")];
    await type(first!, "one");
    expect(second!.value).toBe("");
  });

  it("shows a placeholder while a structured part is pending", () => {
    show([{ type: "table", pending: true }]);
    expect(host.textContent).toBe("Loading…");
  });

  it("renders text through renderText, and in Chinese with zhLabels", () => {
    show([{ type: "text", text: "**hi**" }, { type: "nope" }], {
      renderText: (text) => <strong>{text.replaceAll("*", "")}</strong>,
      labels: zhLabels,
    });
    expect($("strong").textContent).toBe("hi");
    expect(host.textContent).toContain("暂不支持显示此内容");
  });

  it("renders on the server", () => {
    const html = renderToString(
      <ChatContentProvider>
        <MessageContent
          messageId="m"
          parts={[
            { type: "text", text: "hello" },
            { type: "resource_link", name: "a", mimeType: "image/png", uri: "/a.png", width: 10, height: 10 },
            { type: "elicitation", message: "?", requestedSchema: { type: "object", properties: {} } },
            { type: "resource", resource: { uri: "ui://a", mimeType: "text/html;profile=mcp-app", text: "Hi" }, height: 90 },
          ]}
        />
      </ChatContentProvider>,
    );
    expect(html).toContain("hello");
    expect(html).toContain('src="/a.png"');
    // The frame is there with its height; the content follows in the browser.
    expect(html).toContain('style="height:90px"');
  });
});
