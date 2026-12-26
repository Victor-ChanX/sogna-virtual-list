# How sogna-virtual-list compares

**English** | [简体中文](./comparison.zh-CN.md)

This page is meant to help you pick a library, including when that library is
not this one. Claims about other projects come from their own documentation,
checked on 2026-12-21, with links below. Sizes and timings were measured by
us; the method is at the end so you can reproduce them. If something here is
out of date, please open an issue.

## The short version

| If you need… | Consider |
| --- | --- |
| A chat or AI-conversation list in React — streaming, loading history, keeping the reader's place — under the MIT license | **sogna-virtual-list** |
| The most complete chat list component, with a company behind it, and a budget for it | **Virtuoso Message List** (commercial) |
| Grids, tables, grouped lists, or horizontal lists, from a library with years of production use | **react-virtuoso** |
| Full control over markup, or a framework other than React | **TanStack Virtual** or **virtua** |
| The smallest possible bundle | **virtua** or **react-window** |

## Feature comparison

"—" means the documentation we checked does not mention it, not that it is
impossible.

| | sogna-virtual-list | react-virtuoso | Virtuoso Message List | TanStack Virtual | virtua | react-window |
| --- | --- | --- | --- | --- | --- | --- |
| Version checked | 0.4.1 | 4.18.27 | 1.25.4 | 3.15.4 | 0.56.1 | 2.5.7 |
| License | MIT | MIT | Commercial | MIT | MIT | MIT |
| Frameworks | React | React | React | React, Vue, Svelte, Solid, Lit, Angular | React, Vue, Solid, Svelte, Angular | React |
| Style | Component | Component | Component | Headless (you render the markup) | Component | Component |
| Items of unknown height | Yes | Yes | Yes | Yes (`measureElement`) | Yes | Yes (`useDynamicRowHeight`) |
| Follow the bottom while content streams | Yes (`scrollModifier`) | `followOutput` | Yes (`scrollModifier`) | Chat guide (`anchorTo: 'end'`, `followOnAppend`) | Reverse scrolling; no follow option documented | — |
| Prepend without a jump | Yes | `firstItemIndex` | Yes | Chat guide | `shift` | — |
| Scroll with the window / a parent | Both | Both | — | Window | Window | Window |
| Sticky group headers | Yes (separators only) | `GroupedVirtuoso` | — | — | — | — |
| Grid / table / horizontal | No | All three | — | All three | Grid, horizontal | Grid |
| Bundle size, min + gzip (measured) | 8.7 kB | 21.2 kB | 27.2 kB | 13.1 kB | 4.1 kB | 6.9 kB |

Sources:
[react-virtuoso](https://github.com/petyosi/react-virtuoso) and its
[API reference](https://virtuoso.dev/react-virtuoso/api-reference/virtuoso/);
[Virtuoso Message List](https://virtuoso.dev/message-list/) and its
[licensing](https://virtuoso.dev/message-list/licensing/) and
[pricing](https://virtuoso.dev/pricing/) pages;
[TanStack Virtual](https://tanstack.com/virtual/latest/docs/introduction) and
its [chat guide](https://tanstack.com/virtual/latest/docs/chat);
[virtua](https://github.com/inokawa/virtua);
[react-window](https://github.com/bvaughn/react-window).

## Where sogna-virtual-list is the weaker choice

- **It is young.** 1.0 is recent, and there is one maintainer. react-virtuoso and
  TanStack Virtual have had years of bug reports from a large number of
  applications; this library has not. It has been used in the maintainer's
  own projects, but that is a much smaller sample.
- **It only does vertical lists, in React.** No grids, tables, or horizontal
  lists, and none are planned. Group headers are separators: there is no
  collapsing and no group-level API.
- **Mobile coverage is emulated, not on real devices.** Besides the desktop
  suite, a phone suite runs in Pixel 7 and iPhone 15 profiles (touch input,
  phone viewports, pixel densities of 2.625 and 3), including real touch
  flings with momentum in Chromium. iOS Safari moves the scroller on its own
  during a drag and the momentum after it; the list handles that, and tests
  imitate it, but Safari's own momentum, rubber-band overscroll and collapsing
  toolbar are only checked by hand, in the iOS Simulator.
- **Very large lists cost more per update.** Scrolling is O(log n) and stays
  around 1 µs per scroll update at any size. But every *data change* — a
  streamed token, a prepended page — is O(n) in the list length:

  | Items | Per streamed token | Per prepended page of 50 |
  | ---: | ---: | ---: |
  | 1,000 | 0.1 ms | 0.2–0.4 ms |
  | 10,000 | 0.9–1.7 ms | 2 ms |
  | 100,000 | 11–20 ms | 22–25 ms |

  This is engine time only, before React renders. Up to about ten thousand
  items it is negligible; at a hundred thousand, one streamed token can take
  a whole 60 fps frame (16.7 ms). For streamed tokens, the higher figure is
  with the default `itemIdentity`; passing `(item) => item.id` is cheaper.
- **It is not the smallest.** virtua and react-window are smaller.

## Where it is the stronger choice

- **The chat behaviors are built in, and free.** Following a stream only while
  the reader is at the bottom, keeping the viewport still when history is
  prepended or old messages are trimmed, and firing `onStartReached` once per
  visit to the top (so loading history cannot loop) are each one prop or one
  `scrollModifier`, not code you write and debug yourself.
- **Those behaviors are tested in real browsers, frame by frame.** The
  Playwright suite samples row positions on every animation frame in Chromium,
  Firefox, and WebKit, and fails if the content moves for even one frame.
- **It works in the three common layouts:** its own scroll box, the window,
  or a parent element, with other content above the list.
- **It ships test helpers** (`SognaVirtualListTestingContext`,
  `installTestHarness`) so you can test your own list in jsdom.

## A note on Virtuoso

Some internal engine primitives are adapted from MIT-licensed react-virtuoso;
see [NOTICE.md](../NOTICE.md). If you know Virtuoso Message List, the
`data` + `scrollModifier` model will look familiar. This library is not
affiliated with or endorsed by Virtuoso, and it is not a drop-in replacement
for the Message List: its props and behavior differ, and it has not been
tested as one. If you need vendor support or the Message List's feature set,
its license is the better buy.

## How the numbers were measured

**Bundle size.** Each library was installed from npm (the versions in the
table) and its main entry was bundled on its own with esbuild — minified, ESM,
React excluded — then gzipped at level 9. Entries: `SognaVirtualList`,
`Virtuoso`, `VirtuosoMessageList` + `VirtuosoMessageListLicense`,
`useVirtualizer`, `VList`, `List` + `useDynamicRowHeight`. Your bundler and
the parts you import will change the numbers; the ratios are what matter.

**Engine cost.** The list engine was driven directly (no DOM, no React) on an
Apple M2 Max with Node.js 26: 200 streamed tokens each replacing the last item
with a new object, one prepended page of 50 items, and 1,000 scroll updates,
at each list size.
