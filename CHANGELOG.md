# Changelog

## 1.1.0

Rich chat messages, and fixes for reading history on phones. The API of existing
lists does not change.

### Added

- **`sogna-virtual-list/chat`**, an optional entry point that renders rich
  messages inside the list. It takes the content blocks of the Model Context
  Protocol: text, images, audio, files, questions to the reader (elicitation),
  and MCP Apps, which covers any HTML a model writes. Tables, cards and your own
  part types go next to them. Images reserve their space before they load,
  drafts and expanded states survive scrolling out of view, apps run in a
  sandboxed frame, and data and URLs from a model are checked before they are
  used. Styles are in `sogna-virtual-list/chat.css`. See "Rich Messages" in the
  README.
- `keepInPlace(element, change)` on the list methods. When a reader at the
  bottom of the list expanded something, the list stayed at the bottom and the
  control they had just used jumped up by the added height. Wrap the change in
  this method and the control stays where it is.
- A development-only warning when `ItemContent` is written inline in JSX. That
  makes it a new component on every render and remounts all rows: form fields
  lose the focus and embedded apps reload. The README examples now define it
  outside the component.

### Fixed

- **iOS: scrolling up through history.** iOS ignores scroll positions that are
  set while a finger drags the list or momentum runs. Messages loaded above
  during a drag threw the reader to the top of the new page, and rows turning
  out taller or shorter than estimated made the text jump and stopped a flick
  early. Such corrections now wait until the scroller is at rest, without
  anything moving on screen.
- **A list at the bottom stays there when the space around the messages
  changes:** an on-screen keyboard that resizes the page, a phone turned on its
  side, or a `Footer` or `StickyFooter` that grows, such as a composer or a
  typing indicator. The last messages used to end up out of sight, and streaming
  replies were no longer followed.
- Loading or trimming history above no longer creates the rows on screen again.
  A field being filled in keeps the focus, and an app in a message is not
  reloaded.

### Changed

- `sideEffects` in package.json now lists CSS files, so bundlers keep the
  stylesheet import. JavaScript is tree-shaken as before.

## 1.0.1

Documentation and package metadata only; the code is unchanged.

- The documentation site with live examples is at https://sogna.dev
  (Chinese at https://sogna.dev/zh/). Both READMEs link to it, and it is the
  package's homepage on npm.
- More precise npm keywords.

## 1.0.0

The first stable release. From here on the package follows semantic
versioning: everything exported from `sogna-virtual-list` and
`sogna-virtual-list/testing` is public API, and only a new major version
changes it incompatibly.

There are no new features. This release settles the API, fixes packaging for
TypeScript CommonJS projects, and fixes one layout bug.

### Upgrading from 0.4

Three changes, and only if they apply to you:

1. **Test helpers moved.** Import `SognaVirtualListTestingContext`,
   `installTestHarness`, `TestHarness` and `SognaVirtualListTestingContextValue`
   from `sogna-virtual-list/testing` instead of `sogna-virtual-list`.

   ```diff
   - import { installTestHarness } from "sogna-virtual-list";
   + import { installTestHarness } from "sogna-virtual-list/testing";
   ```

2. **Custom scroll animations take milliseconds.** A `behavior` function now
   returns `{ duration, easing }` with `duration` in milliseconds, instead of
   `{ animationFrameCount, easing }`. Multiply the old frame count by 16.7.

   ```diff
   - behavior: () => ({ animationFrameCount: 18, easing })
   + behavior: () => ({ duration: 300, easing })
   ```

3. **No `computeItemKey`? Add one.** Nothing breaks without it, but rows are
   then keyed by index and remount on every prepend; development builds now
   warn about it once.

### Breaking

- The test helpers moved to the `sogna-virtual-list/testing` entry point, so
  they no longer ship in application bundles.
- A custom `ScrollBehavior` function returns `duration` in milliseconds. The
  old frame count assumed 60 fps, which was wrong on 120 Hz screens.

### Fixed

- **TypeScript with CommonJS:** projects using `node16` or `nodenext`
  resolution got ES module types for a CommonJS file. Each entry point now has
  `.d.cts` declarations for `require`. arethetypeswrong reports no problems
  under any resolution mode.
- **Reading the package manifest:** `sogna-virtual-list/package.json` is now
  exported, so tools that read it no longer fail.
- **Padding on the list's scroller:** a bottom-up list no longer stops short
  of the bottom and cuts off the last message, and a short conversation no
  longer sits under the bottom padding.

### Added

- A development-only warning, once per page, when `computeItemKey` is missing.
- A phone test suite in Pixel 7 and iPhone 15 profiles: touch input, phone
  viewports, pixel densities of 2.625 and 3, and real touch flings with
  momentum in Chromium.
- CONTRIBUTING, SECURITY, issue forms, and a comparison with other virtual
  lists (`docs/comparison.md`).

### Changed

- The React peer range is written as `>=18`. It accepts the same versions as
  before.

## 0.4.1

A repackaged 0.4.0. **Use this instead of 0.4.0**, which was published without
its build output (`dist/`) and cannot be imported. The code is identical.

### Fixed

- The package contains `dist/` again.
- Publishing now stops if an entry point named in `package.json` is missing
  right after the tarball is packed (`postpack`).

## 0.4.0

> Broken on npm — published without `dist/`. Install 0.4.1.

Two features that widen where the list can be used, and four fixes found by a
new real-browser test suite. No breaking changes.

### Added

- `useWindowScroll` and `customScrollParent`: virtualize against the window or
  an ancestor element that scrolls, with other content above and below the
  list. Streaming, prepend anchoring, `scrollToItem` and the start/end
  callbacks behave the same as with the list's own scroller. Server-rendered
  markup matches the client's in both modes.
  ([#1](https://github.com/Victor-ChanX/sogna-virtual-list/issues/1))
- Group headers — `computeItemGroup`, `GroupHeader`, `stickyGroupHeader` — for
  date separators: inline above each group's first item, and pinned to the top
  of the viewport for the group being read. The next group's header pushes the
  pinned one out. Exported type: `GroupHeaderContent`.
  ([#9](https://github.com/Victor-ChanX/sogna-virtual-list/issues/9))
- A Playwright suite that drives the list in Chromium, Firefox and WebKit with
  real text layout and wheel input, sampling row positions every animation
  frame. It runs in CI next to the jsdom unit suite.
- A Simplified Chinese README (`README.zh-CN.md`).

### Fixed

- `onStartReached` no longer fires while a bottom-up list mounts, which made a
  chat load a page of history every time it was opened.
  ([#4](https://github.com/Victor-ChanX/sogna-virtual-list/issues/4))
- A streamed message keeps its measured height when `itemIdentity` is left at
  its default. Following the README's streaming example used to leave the list
  tens of pixels too long or too short under the message until its text
  wrapped. ([#5](https://github.com/Victor-ChanX/sogna-virtual-list/issues/5))
- Interrupting a smooth scroll with the wheel, a touch or the keyboard no
  longer jumps to the scroll's target on the next update.
  ([#6](https://github.com/Victor-ChanX/sogna-virtual-list/issues/6))
- Scrolling up through rows that were never measured no longer makes the
  visible content jump with the default `increaseViewportBy` of 0.
  ([#7](https://github.com/Victor-ChanX/sogna-virtual-list/issues/7))

### Changed

- "At bottom" is computed from the real position of the list's end. A list
  whose top edge is still on screen below a `Header` is no longer reported as
  at the bottom while its last item is out of view.
- The development warning for `useWindowScroll` / `customScrollParent` is
  gone, since both are now implemented.

## 0.3.0

Public-API cleanup ahead of open-sourcing the repository. No behavior changes.

### Removed (breaking)

- `SognaVirtualListLicense` and `SognaVirtualListLicenseProps`. The component
  was a no-op passthrough with a `licenseKey` prop that was never read — this
  package is MIT licensed and has no licensing gate. Delete the wrapper; the
  list works without it.
- `useWindowScroll` and `customScrollParent` are gone from
  `SognaVirtualListProps`. They were declared but never implemented. Both are
  still accepted-and-ignored at runtime (with a dev warning) so JavaScript
  callers do not spread unknown attributes onto the scroller element. Real
  support for external scroll containers is tracked in
  [#1](https://github.com/Victor-ChanX/sogna-virtual-list/issues/1).

### Added

- GitHub Actions CI: typecheck, tests, build, and `npm pack` verification on
  Node 20/22/24, plus a job that runs the suite against the React 18 end of the
  declared peer range, plus a Node 18 install/typecheck/build job that keeps the
  `engines: >=18` claim honest. The test suite itself requires Node 20.19+
  because jsdom 27 needs `require(ESM)`; this does not affect consumers.

### Maintenance

- Cleared every `npm audit` advisory in the development toolchain: vulnerable
  dev dependencies were updated within their existing ranges, and transitive
  `semver` / `minimatch` are pinned through `overrides` until their parents
  ship a fix. Development-only — the published package has no runtime
  dependency other than React, so consumers are unaffected.

## 0.2.0

Foundation hardening release: the internal state management was rebuilt around
a framework-agnostic engine so that chat-critical scroll behaviors are correct
and fast. The public API is unchanged apart from additions.

### Fixed

- At-bottom detection no longer degrades after the list grows (stale-closure
  scroll handler rebuilt; all handlers now read live engine state).
- Prepending history no longer jumps the viewport: anchoring is computed by
  item identity from post-measurement geometry instead of stale DOM
  `scrollHeight`.
- An item measurement can no longer cancel a pending prepend anchor and yank
  the user to the bottom (pending scroll intents are now three independent
  channels with `scroll-to > anchor > follow-bottom` priority).
- Measured heights stay attached to their items across prepend/insert/delete:
  the size cache is keyed by `itemIdentity`, not array index.
- A parent re-render recreating the controlled `data` wrapper around the same
  array no longer re-applies the scroll modifier (the instruction is the data
  array identity plus the modifier semantics).
- An autoscroll callback returning item location `0` is respected.
- `location.done()` fires when a smooth scroll actually completes (or never,
  if interrupted), not immediately.
- `scrollIntoView` resolves `"LAST"`/negative indices correctly and accounts
  for sticky header/footer overlap.
- `batch()` coalesces nested updates into one notification.
- Negative item locations follow `Array.prototype.at` semantics (`-1` is the
  last item).
- Height changes above the viewport (window resize reflow, late measurements)
  are compensated so content does not shift under the reader.
- Fractional heights are measured via `getBoundingClientRect`/`borderBoxSize`
  (no more `Math.ceil` sub-pixel drift).
- `useLayoutEffect` SSR warning removed; the server snapshot renders an empty
  scroller safely.
- `initialLocation` is applied exactly once under React `StrictMode`.

### Performance

- O(log n) scroll math via a Fenwick offset tree (was O(n) on every scroll
  event and every measurement).
- One shared `ResizeObserver` for all rows with stable per-key ref callbacks
  (observers were previously detached and re-attached for every visible row on
  every render — every token during streaming).
- Scroll events are rAF-coalesced; snapshots keep referential identity when
  nothing changed, so context consumers stop re-rendering every frame.
- Smooth scrolling is time-based (consistent duration at any refresh rate),
  chases live targets (streaming growth during the animation), and is
  interruptible by user input; `prefers-reduced-motion` is respected.

### Added

- `onStartReached` / `onEndReached` edge-triggered callbacks with re-arm
  semantics safe for infinite history loading, plus `atTopThreshold` /
  `atBottomThreshold` props.
- `ListScrollLocation.isAtTop` and `ListScrollLocation.firstVisibleItemIndex`.
- `SognaVirtualListTestingContextValue.getItemHeight` for per-item
  deterministic heights in tests, and an exported `installTestHarness` with a
  controllable `ResizeObserver` mock.
- A bilingual documentation site with live demos, in its own repository
  (`sogna-virtual-list-site`).

### Removed

- ~1,700 lines of unused vendored engine code (`urx`, `AATree`,
  `binaryArraySearch`) that was never wired up.

## 0.1.0

- Initial public npm release of `sogna-virtual-list`.
- Added `SognaVirtualList` with dynamic-height virtualization.
- Added `messageFlow`, defaulting to top-down message layout with an opt-in
  bottom-up mode for classic chat windows.
- Added controlled `data` support with `scrollModifier`.
- Added imperative data methods including `append`, `prepend`, `insert`,
  `deleteRange`, `findAndDelete`, `map`, `mapWithAnchor`, `replace`, `batch`,
  and `removeFromStart`.
- Added scroll methods and hooks:
  `useSognaVirtualListMethods`, `useSognaVirtualListLocation`, and
  `useCurrentlyRenderedData`.
- Added `SognaVirtualListTestingContext` for deterministic React tests.
- Added MIT attribution notices for copied/adapted `react-virtuoso` engine
  primitives.
