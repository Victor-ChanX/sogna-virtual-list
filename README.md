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

export function ChatList({ messages }: { messages: Message[] }) {
  return (
    <SognaVirtualList<Message, null>
      data={{
        data: messages,
      }}
      context={null}
      computeItemKey={({ data }) => data.id}
      ItemContent={({ data }) => (
        <div style={{ padding: "6px 12px" }}>
          <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {data.text}
          </div>
        </div>
      )}
      style={{ height: 480, width: "100%" }}
    />
  );
}
```

For a classic chat window where short conversations sit at the bottom and the
initial view opens on the latest item, use `messageFlow="bottom-up"`.

```tsx
<SognaVirtualList<Message, null>
  data={{ data: messages }}
  messageFlow="bottom-up"
  context={null}
  computeItemKey={({ data }) => data.id}
  ItemContent={({ data }) => <div>{data.text}</div>}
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
      ItemContent={({ data }) => <div>{data.content}</div>}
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
    ItemContent={({ data }) => <div>{data.text}</div>}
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
          ItemContent={({ data }) => <div>{data.text}</div>}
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
<SognaVirtualList<Message, null>
  data={{ data: messages }}
  context={null}
  computeItemKey={({ data }) => data.id}
  computeItemGroup={({ data }) => data.sentAt.slice(0, 10)} // "2026-05-06"
  GroupHeader={({ group, sticky }) => (
    <div className={sticky ? "day day-pinned" : "day"}>{group}</div>
  )}
  ItemContent={({ data }) => <div>{data.text}</div>}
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
  ItemContent={({ data }) => <div>{data.text}</div>}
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
- `ItemContent`: item renderer.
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
      ItemContent={({ data }) => <div>{data.text}</div>}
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
everything exported from `sogna-virtual-list` and `sogna-virtual-list/testing`
is public API, and it only changes incompatibly in a new major version.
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
