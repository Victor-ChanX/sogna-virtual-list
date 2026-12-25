/**
 * The document an MCP App runs in. Its markup comes from a server or straight
 * from a model, so it is treated as hostile:
 *
 * - The frame is sandboxed without `allow-same-origin`: it cannot reach the
 *   page, its cookies or its storage.
 * - The app sits in a second frame inside the first, the "sandbox proxy" of
 *   the MCP Apps specification. A frame may always navigate itself, which
 *   would be a way to send out what the reader typed; only the policy of the
 *   document around it (`frame-src`) can stop that. The inner frame inherits
 *   the whole policy.
 */

/** `_meta.ui.csp` of a UI resource: origins the app declares it needs. */
export interface AppDomains {
  connectDomains?: string[];
  resourceDomains?: string[];
  frameDomains?: string[];
  baseUriDomains?: string[];
}

/** Type and value of every form control, in document order. */
export type SavedFields = unknown[];

/**
 * Passes messages between the page and the app. They can only talk to the
 * frame next to them: an app posts to `window.parent`, as the standard says.
 */
const PROXY = String.raw`addEventListener("message", function (event) {
  var app = document.querySelector("iframe").contentWindow;
  if (event.source === app) parent.postMessage(event.data, "*");
  else if (event.source === parent) app.postMessage(event.data, "*");
});`;

/**
 * Runs in the app's frame before the app and helps markup that does not speak
 * the protocol, such as plain HTML from a model. It offers the app nothing to
 * call; for that there is the standard. Its own messages start with "sogna/".
 *
 * A string rather than a function turned into one, because bundlers and
 * coverage tools may add references to helpers that do not exist in there.
 */
const HELPER = String.raw`function (saved) {
  var post = function (method, params) {
    parent.postMessage({ jsonrpc: "2.0", method: method, params: params }, "*");
  };

  // Content that focuses a field when it loads would take the focus from the
  // message the reader is typing.
  var used = false;
  ["pointerdown", "keydown"].forEach(function (type) {
    addEventListener(type, function (event) { used = used || event.isTrusted; }, true);
  });
  var focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (options) {
    if (used) focus.call(this, options);
  };

  // The frame cannot leave its document, so links are opened by the page.
  addEventListener("click", function (event) {
    var link = event.target.closest && event.target.closest("a[href]");
    var url = link && link.getAttribute("href").trim();
    if (!link || event.defaultPrevented || /^javascript:/i.test(url)) return;
    event.preventDefault();
    if (url.charAt(0) !== "#") {
      post("sogna/link", { url: url });
      return;
    }
    var target = url.length > 1 && document.getElementById(decodeURIComponent(url.slice(1)));
    if (target) target.scrollIntoView();
  });

  // Whatever the reader entered comes back after the row was unmounted, also
  // in content that knows nothing about ui/set-view-state.
  var restoring = false;
  var fields = function () {
    return Array.from(document.querySelectorAll("input, select, textarea"));
  };
  var read = function (field) {
    if (field.type === "checkbox" || field.type === "radio") return field.checked;
    if (field.options) {
      return Array.from(field.options, function (option) { return option.selected; });
    }
    return field.value;
  };
  var write = function (field, value) {
    if (typeof value === "boolean") field.checked = value;
    else if (field.options) {
      Array.from(field.options).forEach(function (option, index) { option.selected = value[index]; });
    } else field.value = value;
  };
  var remember = function () {
    if (restoring) return;
    post("sogna/fields", {
      fields: fields().map(function (field) {
        return /^(file|password|hidden)$/.test(field.type) ? null : [field.type, read(field)];
      })
    });
  };
  addEventListener("input", remember);
  addEventListener("change", remember);
  var restore = function () {
    restoring = true;
    fields().forEach(function (field, index) {
      var was = saved[index];
      if (!was || was[0] !== field.type || String(was[1]) === String(read(field))) return;
      write(field, was[1]);
      // Lets the content update what it derives from the field.
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
    restoring = false;
  };

  var view = innerHeight;
  var height = 0;
  // Changes the content made by itself, not in answer to a new frame size.
  var touched = false;
  var resizing = false;
  var chain = 0;
  var withheld = false;
  var retries = 2;
  var report = function () {
    withheld = false;
    post("sogna/size", { height: height });
  };
  var retry = function () {
    if (!withheld || retries === 0) return;
    retries -= 1;
    report();
  };
  var measure = function () {
    var root = document.documentElement;
    var nextView = innerHeight;
    // scrollHeight is never less than the viewport; the box of the root is,
    // but it misses content that overflows it. The rest is a scrollbar.
    var content = root.scrollHeight > root.clientHeight
      ? root.scrollHeight
      : root.getBoundingClientRect().height;
    var next = Math.ceil(content) + nextView - root.clientHeight;
    // Content sized by the viewport (100vh plus a margin) grows whenever the
    // frame does, and following it would never end. If the content was changed
    // in the same moment, that may be why it grew, but not every time.
    var follows = nextView > view && next - height >= nextView - view - 1;
    var unsure = touched;
    if (follows) chain += 1;
    else if (nextView === view) chain = 0;
    view = nextView;
    touched = false;
    if (next === height) {
      // An image that had its size before it was loaded, for one.
      if (unsure) retry();
      return;
    }
    height = next;
    if (!follows || (unsure && chain < 6)) return report();
    withheld = true;
    // In case it was not the viewport after all, try again once it is quiet.
    if (unsure) setTimeout(retry, 200);
  };
  // Timers rather than animation frames, which stop in frames that are off
  // screen: the height should be right before the reader gets there.
  var timer = 0;
  var schedule = function () {
    if (!timer) timer = setTimeout(function () { timer = 0; measure(); });
  };
  var touch = function () { touched = touched || !resizing; schedule(); };
  addEventListener("DOMContentLoaded", function () {
    new MutationObserver(touch).observe(document, {
      attributes: true, characterData: true, childList: true, subtree: true
    });
    var observer = new ResizeObserver(schedule);
    observer.observe(document.documentElement);
    observer.observe(document.body);
    // After the content's own listeners for this event, which set it up.
    setTimeout(function () { restore(); measure(); });
  });
  addEventListener("resize", function () {
    // Until the handlers and observers that redraw the content have run.
    resizing = true;
    setTimeout(function () { resizing = false; });
    schedule();
  });
  addEventListener("transitionend", touch);
  // Images and stylesheets. Their load events never get as far as the window.
  var loaded = new WeakSet();
  document.addEventListener("load", function (event) {
    // Each is a reason to look again, but not each time it is refreshed.
    if (!loaded.has(event.target)) retries += 1;
    loaded.add(event.target);
    touched = true;
    schedule();
  }, true);
}`;

/** Defaults the content can override: its own styles come later. */
const BASE_STYLE =
  "html{font:16px/1.5 system-ui,sans-serif}body{margin:12px;overflow-wrap:break-word}img,svg,video,canvas{max-width:100%}";

const escapeAttribute = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

function contentPolicy(domains: AppDomains): string {
  const list = (origins: string[] | undefined) => origins?.join(" ") ?? "";
  const resources = list(domains.resourceDomains);

  return [
    // Covers connections, frames and everything else not named below.
    "default-src 'none'",
    "object-src 'none'",
    // Scripts are contained by the sandbox, so inline ones are fine.
    `script-src 'unsafe-inline' ${resources}`,
    `style-src 'unsafe-inline' ${resources}`,
    `img-src data: blob: ${resources}`,
    `media-src data: blob: ${resources}`,
    `font-src data: ${resources}`,
    `connect-src ${list(domains.connectDomains) || "'none'"}`,
    `frame-src ${list(domains.frameDomains) || "'none'"}`,
    `base-uri ${list(domains.baseUriDomains) || "'none'"}`,
    "form-action 'none'",
  ].join("; ");
}

export function frameDocument(
  html: string,
  title: string,
  domains: AppDomains,
  fields: SavedFields,
): string {
  // "<" would let a saved "</script>" end the script.
  const saved = JSON.stringify(fields).replace(/</g, "\\u003c");
  const content = `<script>(${HELPER})(${saved})</script><style>${BASE_STYLE}</style>${html}`;

  return (
    `<!doctype html><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(contentPolicy(domains))}">` +
    `<style>html,body,iframe{border:0;display:block;height:100%;margin:0;overflow:hidden;width:100%}</style>` +
    `<script>${PROXY}</script>` +
    `<iframe title="${escapeAttribute(title)}" srcdoc="${escapeAttribute(content)}"></iframe>`
  );
}
