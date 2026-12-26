# sogna-virtual-list

**English** | [简体中文](./README.zh-CN.md)

[![CI](https://github.com/Victor-ChanX/sogna-virtual-list/actions/workflows/ci.yml/badge.svg)](https://github.com/Victor-ChanX/sogna-virtual-list/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/sogna-virtual-list.svg)](https://www.npmjs.com/package/sogna-virtual-list)
[![license](https://img.shields.io/npm/l/sogna-virtual-list.svg)](./LICENSE)

**Documentation and live examples: [sogna.dev](https://sogna.dev)**

A lightweight React virtual list for chat, feeds, logs, and dynamic-height
message UIs.

`sogna-virtual-list` keeps large, frequently changing lists responsive while
preserving scroll position during common messaging workflows: appending new
items, prepending history, streaming content into an existing row, trimming old
items, and jumping to a known item.

## Features

- Dynamic item measurement with a single shared `ResizeObserver` and
  identity-keyed size caching (sizes survive prepend/insert/delete).
- Scroll-position repair for prepend, append, trim, replace, and streaming
  updates — anchoring is computed from post-measurement geometry, so loading
  history never jumps the viewport.
- O(log n) scroll math (Fenwick offset tree) and rAF-coalesced scroll events.
- Time-based smooth scrolling that chases live targets while content streams,
  is interruptible by user input, and respects `prefers-reduced-motion`.
- `onStartReached`/`onEndReached` edge-triggered callbacks built for infinite
  history loading (no refire during prepend compensation).
- Imperative data and scroll methods through a forwarded ref or hook.
- Scrolls in its own box, with the window, or inside any ancestor element that
  scrolls.
- Group headers for date separators: inline above each group, and pinned to the
  top for the group being read.
- Header, footer, sticky header, sticky footer, empty state, and custom scroller
  slots.
- Optional renderers for rich chat messages: images, files, tables, cards,
  forms, and MCP Apps, in the formats of the Model Context Protocol. A separate
  entry point.
- SSR-safe and React `StrictMode`-safe.
- Tested in real browsers: a Playwright suite checks, frame by frame, that
  content does not jump in Chromium, Firefox, and WebKit.
- TypeScript declarations generated from the source.
- No runtime dependency beyond React and React DOM.

## How It Compares

Pick this library for chat-style lists in React under the MIT license. For
grids, tables, horizontal lists, other frameworks, the smallest bundle, or
lists of a hundred thousand items that change at token rate, another library
is the better choice — [How it compares](https://github.com/Victor-ChanX/sogna-virtual-list/blob/main/docs/comparison.md)
says which, with measured sizes and the trade-offs of this one.

## Install

```bash
npm install sogna-virtual-list
```

React and React DOM are peer dependencies:

```bash
npm install react react-dom
```

## Requirements

- React 18 or React 19.
- Node.js 18 or newer to install and build the package.
- Node.js 20.19 or newer to run the test suite (`jsdom` needs `require(ESM)`
  support). The published package itself has no Node requirement beyond
  `engines` — it has no runtime dependency other than React.
- A browser environment with `ResizeObserver`.

## Basic Usage

The default flow is `top-down`: the first message starts at the top and new
messages grow downward.

```tsx
import { SognaVirtualList } from "sogna-virtual-list";

type Message = {
  id: string;
  author: "user" | "assistant";
  text: string;
};

function MessageRow({ data }: { data: Message }) {
  return (
    <div style={{ padding: "6px 12px" }}>
      <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
        {data.text}
      </div>
    </div>
  );
}

export function ChatList({ messages }: { messages: Message[] }) {
  return (
    <SognaVirtualList<Message, null>
      data={{
        data: messages,
      }}
      context={null}
      computeItemKey={({ data }) => data.id}
      ItemContent={MessageRow}
      style={{ height: 480, width: "100%" }}
    />
  );
}
```

`ItemContent` is a component. Define it outside the component that renders the
list, as above: a function written inline in JSX is a new component on every
render, so all rows remount, form fields lose the focus and embedded apps
reload. The same goes for `Footer` and the other slots. Pass values that change,
such as callbacks, through `context`.

For a classic chat window where short conversations sit at the bottom and the
initial view opens on the latest item, use `messageFlow="bottom-up"`.

```tsx
<SognaVirtualList<Message, null>
  data={{ data: messages }}
  messageFlow="bottom-up"
  context={null}
  computeItemKey={({ data }) => data.id}
  ItemContent={MessageRow}
  style={{ height: 480 }}
/>
```

## Streaming Updates

For streaming text, keep the same item id and update that item with
`scrollModifier: { type: "items-change", behavior: "auto" }`. If the user is
already at the bottom, the list follows the growing item. If the user has
scrolled up, their reading position is preserved.

```tsx
import { SognaVirtualList } from "sogna-virtual-list";
import type { DataWithScrollModifier } from "sogna-virtual-list";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

function MessageRow({ data }: { data: Message }) {
  return <div>{data.content}</div>;
}

function StreamingChat({ messages }: { messages: Message[] }) {
  const data: DataWithScrollModifier<Message> = {
    data: messages,
    scrollModifier: {
      type: "items-change",
      behavior: "auto",
    },
  };

  return (
    <SognaVirtualList<Message, null>
      data={data}
      context={null}
      computeItemKey={({ data }) => data.id}
      ItemContent={MessageRow}
      style={{ height: "100%" }}
    />
  );
}
```

The streamed message is a new object on every token. The list recognizes an
item replaced in place and keeps its measured height, so this works without
further setup. If your updates also reorder or rebuild the array, pass
`itemIdentity={(message) => message.id}` so heights follow items by id.

## Loading Older Items

Use the `prepend` scroll modifier when older items are inserted before the
current data. The visible viewport stays anchored instead of jumping.

```tsx
const data = {
  data: [...olderMessages, ...messages],
  scrollModifier: "prepend" as const,
};
```

`onStartReached` is the natural trigger: it fires once when the viewport
reaches the top of the list and re-arms only after leaving the top zone.
Because the prepend compensation moves the viewport out of the zone, applying
the loaded page never refires the callback — the classic infinite
history-load loop cannot happen.

```tsx
<SognaVirtualList<Message, null>
  data={data}
  onStartReached={() => loadOlderMessages()}
  // ...
/>
```

### Controlled data semantics

The scroll instruction is the **data array identity** plus the modifier's
semantics. A parent re-render that recreates the `{ data }` wrapper object
around the same array does not re-apply the modifier; passing a new array does.
You do not need to memoize the wrapper — memoize the array itself, which chat
state usually does naturally.

## Scrolling With The Window Or A Parent

By default the list is its own scroll container, so it needs a height. Two
props hand scrolling to something else; other content can sit above and below
the list in both cases.

`useWindowScroll` makes the list a plain block in the page and lets the
document scroll:

```tsx
<main>
  <PageHeader />
  <SognaVirtualList<Message, null>
    useWindowScroll
    data={{ data: messages }}
    context={null}
    computeItemKey={({ data }) => data.id}
    ItemContent={MessageRow}
  />
</main>
```

`customScrollParent` uses an ancestor element that scrolls (it needs
`overflow-y: auto` or `scroll` and a bounded height). Keep the element in
state so the list re-renders once it exists; while it is `null` the list falls
back to its own scroller.

```tsx
function Panel({ messages }: { messages: Message[] }) {
  const [parent, setParent] = useState<HTMLElement | null>(null);

  return (
    <div ref={setParent} style={{ height: 480, overflowY: "auto" }}>
      <PanelHeader />
      {parent ? (
        <SognaVirtualList<Message, null>
          customScrollParent={parent}
          data={{ data: messages }}
          context={null}
          computeItemKey={({ data }) => data.id}
          ItemContent={MessageRow}
        />
      ) : null}
    </div>
  );
}
```

Everything else — following a stream, anchoring on prepend, `scrollToItem`,
the start/end callbacks — works the same in all three modes.
`scrollerElement()` returns whichever element actually scrolls. One limit: if
content above the list changes height without a scroll or resize, the list
picks up its new position on the next one.

## Group Headers

Group consecutive items — chat messages by day, typically — with
`computeItemGroup` and render a header with `GroupHeader`. Adjacent items that
return the same value form a group.

```tsx
function DayHeader({ group, sticky }: { group: React.Key; sticky: boolean }) {
  return <div className={sticky ? "day day-pinned" : "day"}>{group}</div>;
}

<SognaVirtualList<Message, null>
  data={{ data: messages }}
  context={null}
  computeItemKey={({ data }) => data.id}
  computeItemGroup={({ data }) => data.sentAt.slice(0, 10)} // "2026-05-06"
  GroupHeader={DayHeader}
  ItemContent={MessageRow}
  style={{ height: 480 }}
/>
```

The header appears in two places: inline above the first item of each group
(`sticky` is `false`), and pinned to the top of the viewport for the group
being read (`sticky` is `true`). The pinned copy hides while its group's own
header is on screen and is pushed out by the next group's header. Give it an
opaque background so rows do not show through, or pass
`stickyGroupHeader={false}` to keep only the inline headers.

This is meant for separators, not as a grouped-list mode: there is no
collapsing and no group-level scroll method.

## Rich Messages

Messages in an AI chat are rarely just text. The optional entry point
`sogna-virtual-list/chat` renders them inside the list. It has no dependencies
and stays out of your bundle unless you import it. It displays messages;
choosing and uploading files is up to your app.

It has no message format of its own where a standard exists. A message is a list
of content blocks from the [Model Context Protocol](https://modelcontextprotocol.io)
(MCP), so the `content` of a tool result can be passed as it is:

| Content | `type` | Standard |
| --- | --- | --- |
| Text | `text` | MCP `TextContent` |
| Images | `image`, or `resource_link` with a URL | MCP `ImageContent`, `ResourceLink` |
| Files | `resource_link`, `resource` | MCP `ResourceLink`, `EmbeddedResource` |
| Audio | `audio` | MCP `AudioContent` |
| Forms and questions | `elicitation` | MCP elicitation |
| Any interface as HTML | `resource` | [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) |
| Tables, cards | `table`, `card` | None; ready-made components |

```ts
const parts: ChatPart[] = [
  { type: "text", text: "Two huts are free that night:" },
  {
    type: "resource_link",
    uri: "/hut.jpg",
    name: "hut.jpg",
    mimeType: "image/jpeg",
    description: "Lake hut",
    width: 1600,
    height: 1000,
  },
  { type: "resource_link", uri: "/route.pdf", name: "route.pdf", size: 2_400_000 },
  {
    type: "elicitation",
    message: "Who is coming?",
    requestedSchema: {
      type: "object",
      properties: {
        guest: { type: "string", title: "Guest" },
        people: { type: "integer", title: "People", minimum: 1, maximum: 6 },
      },
      required: ["guest"],
    },
  },
];
```

Put `ChatContentProvider` around the list and render each message with
`MessageContent`:

```tsx
import { SognaVirtualList } from "sogna-virtual-list";
import {
  ChatContentProvider,
  MessageContent,
  type ChatPart,
} from "sogna-virtual-list/chat";
import "sogna-virtual-list/chat.css";

type Message = { id: string; role: "user" | "assistant"; parts: ChatPart[] };

function MessageRow({ data }: { data: Message }) {
  return <MessageContent messageId={data.id} parts={data.parts} />;
}

export function Chat({ messages }: { messages: Message[] }) {
  return (
    <ChatContentProvider
      onAction={async (action) => {
        if (action.type === "elicitation") await sendAnswer(action.partId, action.result);
        if (action.type === "button") await sendChoice(action.buttonId, action.value);
      }}
    >
      <SognaVirtualList<Message, null>
        data={{ data: messages }}
        messageFlow="bottom-up"
        context={null}
        computeItemKey={({ data }) => data.id}
        itemIdentity={(message) => message.id}
        ItemContent={MessageRow}
        style={{ height: 480 }}
      />
    </ChatContentProvider>
  );
}
```

- **Images** open in a viewer that pages through the message's images. Pass
  `width` and `height`, which MCP has no fields for: the space is reserved up
  front, so nothing moves when the image arrives. Without them a 4:3 box is
  reserved.
- **Files** a browser can show safely (PDF, plain text, common images, audio,
  video) open in a new tab. Everything else is downloaded, HTML and SVG
  included, because they could run scripts on your origin.
- **Uploads** show their progress, or retry and remove, while a
  `resource_link` or `image` has `upload: { status, progress }`.
- **Questions** take the parameters of an MCP `elicitation/create` request. The
  answer arrives in `onAction` as
  `{ type: "elicitation", result: { action, content } }`, and `result` can be
  returned over MCP unchanged. A question is answered once; pass `result` on the
  part to show one from history. With `mode: "url"` the reader is asked before a
  page is opened.
- **Tables** show 8 rows (`previewRows`) until expanded, scroll sideways, and
  can be copied into a spreadsheet.
- **Cards** report their buttons to `onAction` and lock after one choice with
  `once: true`. For history, set `chosen`.
- **Streaming:** set `pending: true` on a structured part until its data is
  complete.

Return a promise from `onAction` to keep a control busy until it settles. If it
rejects, the reader can try again and keeps their answers. Blocks whose
`annotations.audience` leaves out the user are not shown.

Drafts and expanded states are kept in the provider, because the list unmounts
rows that scroll out of view. That is why message ids must be unique under one
provider. A field that scrolls out of view keeps its text but loses the focus.

### MCP Apps and HTML from the model

A `resource` of type `text/html;profile=mcp-app` runs as an
[MCP App](https://github.com/modelcontextprotocol/ext-apps), with its styles and
scripts. Charts, polls, calculators and the like need no component of yours. Apps
built for other hosts of the standard work as they are, and so does HTML that a
model has just written:

```tsx
const part: ChatPart = {
  type: "resource",
  resource: {
    uri: "ui://chat/poll",
    mimeType: "text/html;profile=mcp-app",
    text: html,
  },
  // Optional: expected height, and the tool call the app belongs to.
  height: 260,
  toolInput: { city: "Kyoto" },
  toolResult: { content: [] },
};
```

A model needs to know how to reach your app, so put this into your prompt. It is
the standard's `ui/message`, without the SDK:

```html
<button onclick="say('Ridge')">Ridge</button>
<script>
  function say(text) {
    parent.postMessage({
      jsonrpc: "2.0", id: 1, method: "ui/message",
      params: { role: "user", content: [{ type: "text", text }] },
    }, "*");
  }
</script>
```

Requests from apps arrive in `onAction`, and what you return is the result:

```tsx
<ChatContentProvider
  appHost={{ hostCapabilities: { serverTools: {} }, hostContext: { theme: "light" } }}
  onAction={async (action) => {
    if (action.type !== "app") return;
    if (action.method === "ui/message") await sendMessage(action.params);
    if (action.method === "tools/call") {
      return client.callTool(action.params as { name: string });
    }
  }}
>
```

- The library answers `ui/initialize`, `ui/open-link`,
  `ui/request-display-mode` (always `inline`), `ui/set-view-state` and `ping`
  itself and follows the size the app reports. `ui/message`, `tools/call`,
  `resources/read`, `ui/update-model-context` and other requests are yours.
  Declare the ones you handle in `appHost.hostCapabilities`.
- An app is reloaded when it scrolls out of view and back. The state it saved
  with `ui/set-view-state` is handed back, and so are texts and choices in form
  fields. To keep the state across page reloads, as the standard asks, store it
  when `ui/set-view-state` arrives in `onAction` and pass it as `viewState`.
- `height` is the expected height in pixels, 240 by default. The frame adjusts to
  the content, but a good guess avoids movement while it loads.

Apps run in a sandboxed frame. They cannot reach your page, its cookies or its
storage, and load only from the origins declared in the resource's
`_meta.ui.csp`; none are allowed if there are none. A chart library from a CDN,
for example, needs `_meta: { ui: { csp: { resourceDomains: ["https://cdn.jsdelivr.net"] } } }`.
`allowUrl(origin, "app")` can refuse declared origins.

- **Confirm what matters in your app.** `ui/message` is only accepted while the
  reader is using the app, but `tools/call` may come at any time; `userActive`
  tells you which it was. The author of the app decides what a button says and
  what it sends. Ask again before you pay for or delete something.
- Apps have a white background in any theme, since generated markup often sets
  only its text color. Apps that support themes follow `hostContext.theme`; the
  color behind them is `--svl-app-surface`.
- If your page has a Content Security Policy, it applies to apps too. Without
  `'unsafe-inline'` in `script-src`, they are shown at the expected height, but
  their scripts do not run.
- The frame has no origin of its own, which is stricter than the standard:
  `localStorage` and cookies are not available to apps, and neither are the
  camera, the microphone and fullscreen.
- A script that never ends can freeze the page in browsers that run the frame in
  the same process.

### Your own part types

This is optional: use it when a part should be one of your own components. Pass
`renderers` to add part types or replace built-in ones. State kept with
`usePartState` survives scrolling, and `useKeepInPlace` keeps a control under
the pointer when it expands something:

```tsx
import {
  useChatAction,
  useKeepInPlace,
  usePartState,
  type PartRendererProps,
} from "sogna-virtual-list/chat";

type PollPart = { type: "poll"; id: string; question: string; details: string };

function Poll({ part }: PartRendererProps<PollPart>) {
  const [open, setOpen] = usePartState("open", false);
  const keepInPlace = useKeepInPlace();
  const send = useChatAction();

  return (
    <div>
      <p>{part.question}</p>
      <button onClick={() => void send("vote", "yes")}>Yes</button>
      <button
        onClick={(event) => keepInPlace(event.currentTarget, () => setOpen(!open))}
      >
        Details
      </button>
      {open ? <p>{part.details}</p> : null}
    </div>
  );
}

const renderers = { poll: Poll };
// <ChatContentProvider renderers={renderers}>
```

### Model output is not trusted

Text is never inserted as HTML, unless your own `renderText` does so, and MCP
Apps are kept apart from your page. URLs must
be `http(s)`, `blob:` or relative (also `data:image/` for images, `mailto:` and
`tel:` for links). Malformed parts, unknown types and renderers that throw show
a short note instead of breaking the message. Images load as soon as they are
rendered, so a manipulated model could leak data through an image URL; use
`allowUrl` to accept only hosts you know.

### Provider props

- `onAction(action)`: buttons, answers, upload retry and remove, requests from
  MCP Apps, and actions from your own renderers.
- `renderers`: components by part type.
- `renderText(text, info)`: render text parts, e.g. as Markdown. Plain text by
  default.
- `resolveUrl(part)`: supply a URL for a `resource_link`, when links expire or
  its `uri` means something only to an MCP server. Called when a file is opened,
  and once for an image that failed to load or cannot be loaded.
- `onOpenFile(part)`: open files in your own viewer.
- `allowUrl(url, use)`: reject URLs; `use` is `"image"`, `"link"` or `"app"`.
- `appHost`: what MCP Apps are told about your app: `hostInfo`,
  `hostCapabilities` and `hostContext`, as in the standard.
- `labels`: texts, in English by default. `zhLabels` is included.

Colors and corners follow CSS variables you can set on any ancestor:
`--svl-accent`, `--svl-on-accent`, `--svl-border`, `--svl-surface`,
`--svl-error`, `--svl-radius` and `--svl-app-surface`. Text color and font come from your page.

## Imperative API

Use a ref when the owner component needs to control the list:

```tsx
import { createRef } from "react";
import {
  SognaVirtualList,
  type SognaVirtualListMethods,
} from "sogna-virtual-list";

const ref = createRef<SognaVirtualListMethods<Message, null>>();

<SognaVirtualList<Message, null>
  ref={ref}
  data={{ data: messages }}
  context={null}
  ItemContent={MessageRow}
/>;

ref.current?.scrollToItem({ index: "LAST", align: "end", behavior: "smooth" });
```

Item locations accept `"LAST"` and negative indices with `Array.prototype.at`
semantics (`-1` is the last item). For smooth scrolls, an optional `done`
callback fires when the animation actually completes; it does not fire if the
user interrupts the scroll or a newer scroll supersedes it.

`behavior` is `"smooth"`, `"auto"`, `"instant"`, or a function that returns
your own duration in milliseconds and easing curve:

```tsx
ref.current?.scrollToItem({
  index: "LAST",
  behavior: () => ({ duration: 300, easing: (t) => 1 - (1 - t) ** 3 }),
});
```

Use `useSognaVirtualListMethods` from inside the list tree:

```tsx
import { useSognaVirtualListMethods } from "sogna-virtual-list";

function AddMessageButton() {
  const methods = useSognaVirtualListMethods<Message, null>();

  return (
    <button
      type="button"
      onClick={() => {
        methods.data.append(
          [{ id: crypto.randomUUID(), role: "assistant", content: "New item" }],
          "smooth",
        );
      }}
    >
      Add
    </button>
  );
}
```

Data methods:

- `append(data, autoscrollToBottom?)`
- `prepend(data)`
- `insert(data, offset, autoscrollToBottom?)`
- `deleteRange(offset, count)`
- `find(predicate)`
- `findIndex(predicate)`
- `findAndDelete(predicate)`
- `map(callback, autoscrollToBottomBehavior?)`
- `mapWithAnchor(callback, anchorItemIndex)`
- `replace(data, options?)`
- `batch(callback, autoscrollToBottom?)`
- `removeFromStart(count)`
- `get()`
- `getCurrentlyRendered()`

Scroll methods:

- `scrollToItem(location)`
- `scrollIntoView(location)`
- `getScrollLocation()`
- `scrollerElement()`
- `cancelSmoothScroll()`
- `height(item)`
- `keepInPlace(element, change)`: run a change that resizes a row, such as
  expanding a card, and leave `element` where it is on screen. Call it from an
  event handler.

## Scroll Modifiers

`scrollModifier` tells the list how to repair scroll position after data
changes.

```ts
type ScrollModifier =
  | "prepend"
  | "remove-from-start"
  | "remove-from-end"
  | {
      type: "item-location";
      location: ItemLocation;
      purgeItemSizes?: boolean;
    }
  | {
      type: "auto-scroll-to-bottom";
      autoScroll: AutoscrollToBottom;
    }
  | {
      type: "items-change";
      behavior: ScrollBehavior | { location: () => ItemLocation | null };
    };
```

Common choices:

- `"prepend"` for loading older items above the viewport.
- `"remove-from-start"` for trimming old items from the beginning.
- `{ type: "items-change", behavior: "auto" }` for streaming updates.
- `{ type: "item-location", location: { index: "LAST", align: "end" } }` for
  replacing data and jumping to the latest item.
- `{ type: "auto-scroll-to-bottom", autoScroll: true }` for appending only when
  the user is already at the bottom.

## Props

The main component is generic:

```tsx
<SognaVirtualList<Data, Context> />
```

Core props:

- `data`: controlled data with an optional `scrollModifier`.
- `initialData`: uncontrolled initial data.
- `context`: arbitrary value passed to render slots.
- `messageFlow`: `"top-down"` by default. Use `"bottom-up"` for classic
  bottom-aligned chat behavior.
- `computeItemKey`: stable key resolver.
- `ItemContent`: component that renders an item. Define it outside your
  component.
- `Header`, `StickyHeader`, `Footer`, `StickyFooter`, `EmptyPlaceholder`:
  optional slot components.
- `ScrollElement`: custom scroll element component or `"div"`.
- `onScroll`: receives the current `ListScrollLocation` (including `isAtTop`,
  `isAtBottom`, `firstVisibleItemIndex`, and `lastVisibleItemIndex`).
- `onRenderedDataChange`: receives the currently rendered data range.
- `onStartReached` / `onEndReached`: edge-triggered when the viewport reaches
  the top/bottom of the list; re-armed after leaving the zone.
- `atTopThreshold` / `atBottomThreshold`: pixel distance that counts as being
  at an edge (default 4).
- `shortSizeAlign`: `"top"`, `"bottom"`, or `"bottom-smooth"`. Overrides the
  alignment implied by `messageFlow`.
- `increaseViewportBy`: extra pixels rendered above and below the viewport.
- `itemIdentity`: what makes an item "the same item" across data changes;
  measured heights are cached by it. Defaults to the object itself — pass
  `(item) => item.id` when items are recreated.
- `enforceStickyFooterAtBottom`: keeps the sticky footer pinned when possible.
- `useWindowScroll`: scroll with the window instead of an own scroller.
- `customScrollParent`: scroll inside the given ancestor element.
- `computeItemGroup` / `GroupHeader`: group consecutive items and render a
  header for each group.
- `stickyGroupHeader`: pin the current group's header to the top (default
  `true`).

## Testing

The test helpers live in their own entry point, `sogna-virtual-list/testing`,
so they never end up in an application bundle.

`SognaVirtualListTestingContext` lets tests provide deterministic viewport and
item sizes. `getItemHeight` (optional) resolves heterogeneous per-item heights;
it takes precedence over the flat `itemHeight`.

```tsx
import { SognaVirtualList } from "sogna-virtual-list";
import { SognaVirtualListTestingContext } from "sogna-virtual-list/testing";

render(
  <SognaVirtualListTestingContext.Provider
    value={{
      viewportHeight: 400,
      itemHeight: 40,
      getItemHeight: (data) => heights.get((data as Message).id) ?? 40,
    }}
  >
    <SognaVirtualList
      data={{ data: messages }}
      context={null}
      ItemContent={MessageRow}
    />
  </SognaVirtualListTestingContext.Provider>,
);
```

For jsdom, `installTestHarness` installs a controllable `ResizeObserver` mock
and an `Element.scrollTo` stub, and lets tests simulate streaming growth:

```ts
import { installTestHarness } from "sogna-virtual-list/testing";

const harness = installTestHarness();
// ...render, interact...
harness.resize(rowElement, 120); // the row grew to 120px
harness.restore();
```

## Versioning

From 1.0, the package follows [semantic versioning](https://semver.org/):
everything exported from `sogna-virtual-list`, `sogna-virtual-list/chat` and
`sogna-virtual-list/testing` is public API, and it only changes incompatibly in
a new major version. The `svl-` class names are not; use the CSS variables.
Upgrading from 0.x? See
[the 1.0.0 changelog entry](./CHANGELOG.md#100) for the three changes to make.

## Development

```bash
npm install
npm run typecheck
npm run test
npm run build
npm run pack:dry-run
```

The unit suite runs in jsdom. A second suite drives the list in real browsers
with Playwright — real text layout, real `ResizeObserver`, real wheel input —
and checks, frame by frame, that content does not jump:

```bash
npx playwright install chromium firefox webkit
npm run test:e2e
```

The specs live in `e2e/`, next to the fixture page they drive.

The documentation site with live streaming/prepend demos lives in its own
repository: [`sogna-virtual-list-site`](https://github.com/Victor-ChanX/sogna-virtual-list-site).

Run the full local validation before publishing:

```bash
npm run validate
```

## Publishing

This package is configured for public npm publishing.

```bash
npm login
npm version patch
npm publish --access public
```

Repository:

```text
git@github.com:Victor-ChanX/sogna-virtual-list.git
```

## License And Notices

MIT. See `LICENSE`.

Some internal engine primitives under `src/engine` are copied or adapted from
MIT-licensed `react-virtuoso`. See `NOTICE.md` and
`THIRD_PARTY_LICENSES.md`.
