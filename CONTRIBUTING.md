# Contributing

Thanks for helping. Bug reports, reproductions, and pull requests are all
welcome. Issues and pull requests can be written in English or Chinese.

## Before you start

- **Bugs:** open an issue with the bug report template. A minimal
  reproduction (a CodeSandbox or StackBlitz link, or a small repository) is
  the single most useful thing you can add — scroll bugs usually depend on
  layout, so a description alone is rarely enough to find them.
- **Features:** open an issue first and describe the problem before writing
  code. The library is deliberately focused on chat-style lists; see
  [How it compares](./docs/comparison.md) for what is in and out of scope.
  Grids, tables, and horizontal lists are out of scope.
- **Security issues:** do not open a public issue. See [SECURITY.md](./SECURITY.md).

## Setup

Node.js 20.19 or newer is needed to run the tests (the published package
itself works with any React 18 or 19 setup).

```bash
npm install
npx playwright install chromium firefox webkit   # once, for the browser tests
```

| Command | What it does |
| --- | --- |
| `npm run typecheck` | TypeScript, no emit |
| `npm run test` | Unit tests (Vitest + jsdom) |
| `npm run test:e2e` | Browser tests (Playwright: Chromium, Firefox, WebKit) |
| `npm run build` | Library build into `dist/` |
| `npm run validate` | Typecheck, unit tests, build, and a dry-run pack |

Run a single browser with `npm run test:e2e -- --project=chromium`, or a
single test with `-g "<part of its name>"`.

## Where things live

| Path | Contents |
| --- | --- |
| `src/engine/` | Framework-agnostic core: data, measured heights (a Fenwick tree), scroll position, pending scroll repairs. No React, no DOM writes. |
| `src/engine/scroll-port.ts` | The only code that knows which element scrolls (the list itself, the window, or a parent). |
| `src/components/` | The React component, which binds the engine through `useSyncExternalStore`. |
| `src/chat/` | The optional `sogna-virtual-list/chat` entry: renderers for rich messages. It may use the list's contexts; the list must not import from it. |
| `src/testing/` | Test helpers that are part of the public API. |
| `e2e/` | Playwright specs and the fixture page they drive. |

## Tests

Most changes need a test, and which kind depends on what can go wrong:

- **Engine arithmetic** (offsets, anchors, size caching) — a unit test in
  `src/engine/*.test.ts`. These are fast and exact.
- **Anything a reader would see move** — a Playwright test in `e2e/`. jsdom
  has no layout and a mocked `ResizeObserver`, so it cannot tell whether a
  scroll repair actually holds in a browser. The specs sample row positions
  once per animation frame (`trackStart` / `trackStop` / `expectHeldStill`),
  so a jump that lasts a single frame fails the test. Positions are compared
  within 1.5 px.

When you fix a bug, first add a test that fails without the fix.

`e2e/mobile.spec.ts` is the phone suite. It runs only in the
`mobile-chromium` (Pixel 7) and `mobile-webkit` (iPhone 15) projects:
`npm run test:e2e -- --project=mobile-chromium --project=mobile-webkit`.
Emulation covers touch input, phone viewports and high pixel densities, and
Chromium can replay real touch flings with momentum. It cannot reproduce iOS
Safari's momentum scrolling, rubber-band overscroll at the edges, or the
toolbar that collapses as you scroll. The tests named `iOS: …` in
`e2e/chat.spec.ts` stand in for one part of that: they put the scroll position
of a drag back in every frame, as iOS does (see `src/engine/ios-gestures.ts`).
For a change that could affect the rest, try it in Safari in the iOS Simulator (Xcode) or on a phone, by opening the
e2e fixture page (`npx vite --config e2e/vite.config.ts --host`) and
streaming, scrolling up and loading history by hand.

The Playwright build of Firefox does not start on some macOS versions. If
that happens, run Chromium and WebKit locally; CI runs all three.

## Pull requests

- Branch from `main`. `main` is protected: changes land through pull requests,
  and all CI checks (unit tests on Node 18–24, React 18, and the three browser
  suites) must pass.
- Keep a pull request to one change. Say what changed and why, and link the
  issue (`Closes #123`).
- User-facing changes get an entry under the next version in
  [CHANGELOG.md](./CHANGELOG.md).
- If you change the README, change **both** `README.md` and
  `README.zh-CN.md`; they are kept section-for-section identical.
- Commit messages follow the prefixes already used in the history:
  `feat:`, `fix:`, `docs:`, `test:`, `ci:`, `chore:`. Mark breaking changes
  with `!` (for example `feat!:`) and describe the migration in the body.

## Releases (maintainers)

1. Open a pull request that bumps the version (`npm version <x.y.z>
   --no-git-tag-version`) and adds the changelog entry. Merge it once CI is
   green.
2. Tag the merge commit (`git tag -a vX.Y.Z`) and push the tag.
3. Run `npm publish` from a clean checkout of `main`. Do not run two publishes
   at once in the same directory: `prepack` deletes and rebuilds `dist/`, and
   an overlapping run can pack an empty `dist/` — that is how 0.4.0 shipped
   broken. A `postpack` check now stops a publish whose entry files are
   missing.
4. Download the published tarball and compare it with a local `npm pack`.
5. Create the GitHub release from the changelog entry.
