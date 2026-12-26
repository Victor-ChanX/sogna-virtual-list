/**
 * Test page for the Playwright suite.
 *
 * It renders one `SognaVirtualList` the way a chat app would — real text that
 * wraps, so every row height comes from the browser's layout — and exposes a
 * small driver on `window.__e2e` so specs can mutate the data and read the
 * list's state without going through UI controls.
 *
 * Configuration comes from the query string:
 *
 * - `flow`      `top-down` (default) | `bottom-up`
 * - `count`     number of initial messages (default 200)
 * - `mode`      `imperative` (default, ref methods) | `controlled` (`data` prop)
 * - `identity`  `id` (default) passes `itemIdentity`; `object` leaves the
 *               default, which is what a caller gets by following the README
 * - `overscan`  `increaseViewportBy` in pixels (default 0)
 * - `autoload`  number of history pages `onStartReached` may load (default 0)
 * - `strict`    `1` wraps the app in React `StrictMode`
 * - `scroller`  `own` (default) | `window` | `parent` — what scrolls. The
 *               external modes put a banner above the list, as a real page
 *               would have.
 * - `pad`       padding in px on the list's own scroller (default 0)
 * - `footer`    `end` puts a footer after the last message, `sticky` one that
 *               stays in view, like a composer. Specs resize `#footer`.
 * - `groups`    group size; when set, every N consecutive messages form a
 *               group with a header (default 0, no grouping)
 */
import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { SognaVirtualList } from "../../src";
import type {
  DataWithScrollModifier,
  ItemLocation,
  ListScrollLocation,
  MessageFlow,
  SognaVirtualListMethods,
} from "../../src";

export interface Message {
  id: string;
  author: "user" | "assistant";
  text: string;
}

export interface FrameStats {
  /** Number of animation frames sampled. */
  samples: number;
  /** Smallest and largest on-screen top of the tracked row, in pixels. */
  min: number;
  max: number;
  /** Frames in which the tracked row was not in the DOM. */
  missing: number;
}

export interface E2EDriver {
  counters: { startReached: number; endReached: number; scrollDone: number };
  location(): ListScrollLocation;
  dataIds(): string[];
  prepend(count: number): void;
  append(count: number, behavior?: "auto" | "smooth" | false): void;
  removeFromStart(count: number): void;
  /** Append an empty assistant message that `streamTick` then grows. */
  streamStart(): void;
  streamTick(words: number): void;
  scrollToItem(location: ItemLocation): void;
  /** The element that actually scrolls in the current `scroller` mode. */
  scrollerElement(): HTMLElement;
  /** Client-coordinate top of the scrolling viewport. */
  viewportTop(): number;
  /** Resolves once scroll position and geometry held still for a few frames. */
  settle(): Promise<void>;
  /** Start sampling a row's on-screen top once per animation frame. */
  trackStart(id: string): void;
  trackStop(): FrameStats;
}

declare global {
  interface Window {
    __e2e?: E2EDriver;
  }
}

const params = new URLSearchParams(window.location.search);
const flow = (params.get("flow") ?? "top-down") as MessageFlow;
const initialCount = Number(params.get("count") ?? 200);
const mode = params.get("mode") ?? "imperative";
const identityMode = params.get("identity") ?? "id";
const overscan = Number(params.get("overscan") ?? 0);
const autoloadPages = Number(params.get("autoload") ?? 0);
const strict = params.get("strict") === "1";
const scrollerMode = params.get("scroller") ?? "own";
const groupSize = Number(params.get("groups") ?? 0);
const scrollerPadding = Number(params.get("pad") ?? 0);
const footerMode = params.get("footer");

/** Height of the banner above the list in the external-scroller modes. */
export const BANNER_HEIGHT = 180;

const WORDS = [
  "virtual", "list", "scroll", "anchor", "stream", "message", "history",
  "viewport", "measure", "offset", "prepend", "append", "bottom", "top",
  "render", "layout", "frame", "token", "height", "window",
];

/** Deterministic pseudo-random in [0, 1) so every run lays out identically. */
function seeded(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;

  return x - Math.floor(x);
}

function words(count: number, seed: number): string {
  const out: string[] = [];

  for (let i = 0; i < count; i += 1) {
    out.push(WORDS[Math.floor(seeded(seed * 31 + i) * WORDS.length)] as string);
  }

  return out.join(" ");
}

/**
 * Messages are numbered on one axis: the initial page is 0..count-1, history
 * loaded later is -1, -2, … Lengths vary from one line to roughly ten, so the
 * mean-height estimate is wrong for most rows — the interesting case.
 */
function makeMessage(n: number): Message {
  const length = 2 + Math.floor(seeded(n + 1000) ** 2 * 90);

  return {
    id: `m${n}`,
    author: Math.abs(n) % 2 === 0 ? "user" : "assistant",
    text: words(length, n + 1000),
  };
}

function range(from: number, to: number): Message[] {
  const out: Message[] = [];

  for (let n = from; n < to; n += 1) {
    out.push(makeMessage(n));
  }

  return out;
}

const itemIdentity = (message: Message) => message.id;

/** The group a message belongs to: its number on the axis, in blocks. */
const groupOfMessage = (message: Message) =>
  Math.floor(Number(message.id.slice(1)) / groupSize);

function GroupHeader({ group, sticky }: { group: React.Key; sticky: boolean }) {
  return (
    <div
      className="group-header"
      data-group={group}
      data-sticky={sticky ? "1" : "0"}
    >
      Group {group}
    </div>
  );
}

const Footer = () => <div id="footer" style={{ background: "#efe", height: 40 }} />;

function Row({ data }: { data: Message }) {
  return (
    <div className="row" data-id={data.id}>
      <div className="author">{data.author}</div>
      <div className="text">{data.text}</div>
    </div>
  );
}

function App() {
  const listRef = useRef<SognaVirtualListMethods<Message, null>>(null);
  const initial = useMemo(() => range(0, initialCount), []);
  const [controlled, setControlled] = useState<DataWithScrollModifier<Message>>(
    { data: initial },
  );
  const controlledRef = useRef(controlled);
  controlledRef.current = controlled;

  // Bounds of the numbering axis, and the id of the message being streamed.
  const state = useRef({
    oldest: 0,
    newest: initialCount,
    streamingId: null as string | null,
    streamSeed: 0,
    pagesLoaded: 0,
  });

  const driver = useMemo<E2EDriver>(() => {
    const counters = { startReached: 0, endReached: 0, scrollDone: 0 };
    const isControlled = mode === "controlled";
    const scroller = (): HTMLElement | null => {
      if (scrollerMode === "window") {
        return document.scrollingElement as HTMLElement | null;
      }

      return document.querySelector<HTMLElement>(
        scrollerMode === "parent"
          ? "#parent"
          : '[data-testid="sogna-virtual-list-scroller"]',
      );
    };

    const viewportTop = () => {
      if (scrollerMode === "window") return 0;

      const element = scroller();

      return element
        ? element.getBoundingClientRect().top + element.clientTop
        : 0;
    };

    const current = (): Message[] =>
      isControlled
        ? (controlledRef.current.data ?? [])
        : (listRef.current?.data.get() ?? []);

    let tracking: {
      id: string;
      stats: FrameStats;
      raf: number;
    } | null = null;

    return {
      counters,
      location: () => listRef.current!.getScrollLocation(),
      dataIds: () => current().map((message) => message.id),

      prepend(count) {
        const s = state.current;
        const older = range(s.oldest - count, s.oldest);
        s.oldest -= count;

        if (isControlled) {
          setControlled((previous) => ({
            data: [...older, ...(previous.data ?? [])],
            scrollModifier: "prepend",
          }));
        } else {
          listRef.current!.data.prepend(older);
        }
      },

      append(count, behavior = "auto") {
        const s = state.current;
        const newer = range(s.newest, s.newest + count);
        s.newest += count;

        if (isControlled) {
          setControlled((previous) => ({
            data: [...(previous.data ?? []), ...newer],
            scrollModifier: {
              type: "auto-scroll-to-bottom",
              autoScroll: behavior,
            },
          }));
        } else {
          listRef.current!.data.append(newer, behavior);
        }
      },

      removeFromStart(count) {
        if (isControlled) {
          setControlled((previous) => ({
            data: (previous.data ?? []).slice(count),
            scrollModifier: "remove-from-start",
          }));
        } else {
          listRef.current!.data.removeFromStart(count);
        }
      },

      streamStart() {
        const s = state.current;
        const message: Message = {
          id: `m${s.newest}`,
          author: "assistant",
          text: "",
        };
        s.newest += 1;
        s.streamingId = message.id;

        if (isControlled) {
          setControlled((previous) => ({
            data: [...(previous.data ?? []), message],
            scrollModifier: { type: "items-change", behavior: "auto" },
          }));
        } else {
          listRef.current!.data.append([message], "auto");
        }
      },

      streamTick(count) {
        const s = state.current;
        const id = s.streamingId;
        if (id === null) throw new Error("streamTick before streamStart");

        s.streamSeed += 1;
        const more = words(count, 5000 + s.streamSeed);
        // Immutable update, as chat state normally does it: the streamed
        // message is a new object on every token.
        const grow = (message: Message): Message =>
          message.id === id
            ? { ...message, text: message.text ? `${message.text} ${more}` : more }
            : message;

        if (isControlled) {
          setControlled((previous) => ({
            data: (previous.data ?? []).map(grow),
            scrollModifier: { type: "items-change", behavior: "auto" },
          }));
        } else {
          listRef.current!.data.map(grow, "auto");
        }
      },

      scrollToItem(location) {
        const withDone: ItemLocation =
          typeof location === "number"
            ? location
            : {
                ...location,
                done: () => {
                  counters.scrollDone += 1;
                },
              };

        listRef.current!.scrollToItem(withDone);
      },

      scrollerElement: () => scroller()!,
      viewportTop,

      settle() {
        return new Promise((resolve) => {
          let stableFrames = 0;
          let frames = 0;
          let last = "";

          const tick = () => {
            const element = scroller();
            const signature = element
              ? [
                  element.scrollTop,
                  element.scrollHeight,
                  element.clientHeight,
                  document.querySelectorAll("[data-index]").length,
                ].join("|")
              : "";

            stableFrames = signature === last ? stableFrames + 1 : 0;
            last = signature;
            frames += 1;

            // 8 identical frames in a row, or give up after ~5s at 60fps and
            // let the assertions that follow report what is wrong.
            if (stableFrames >= 8 || frames > 300) {
              resolve();
            } else {
              requestAnimationFrame(tick);
            }
          };

          requestAnimationFrame(tick);
        });
      },

      trackStart(id) {
        if (tracking) cancelAnimationFrame(tracking.raf);

        const stats: FrameStats = {
          samples: 0,
          min: Number.POSITIVE_INFINITY,
          max: Number.NEGATIVE_INFINITY,
          missing: 0,
        };

        const sample = () => {
          const element = scroller();
          const row = document.querySelector<HTMLElement>(
            `.row[data-id="${id}"]`,
          );

          if (element && row) {
            const top = row.getBoundingClientRect().top - viewportTop();
            stats.min = Math.min(stats.min, top);
            stats.max = Math.max(stats.max, top);
          } else {
            stats.missing += 1;
          }

          stats.samples += 1;
          if (tracking) tracking.raf = requestAnimationFrame(sample);
        };

        tracking = { id, stats, raf: 0 };
        // Sample synchronously first so the starting position is always in.
        sample();
      },

      trackStop() {
        if (!tracking) throw new Error("trackStop before trackStart");

        cancelAnimationFrame(tracking.raf);
        const stats = tracking.stats;
        tracking = null;

        return stats;
      },
    };
  }, []);

  useEffect(() => {
    window.__e2e = driver;

    return () => {
      delete window.__e2e;
    };
  }, [driver]);

  const onStartReached = () => {
    driver.counters.startReached += 1;

    const s = state.current;
    if (s.pagesLoaded >= autoloadPages) return;
    s.pagesLoaded += 1;

    // History arrives asynchronously, like a network response would.
    window.setTimeout(() => driver.prepend(20), 60);
  };

  // The parent scroller is kept in state so the list re-renders once the
  // element exists — the pattern the README recommends.
  const [parent, setParent] = useState<HTMLElement | null>(null);

  const list = (
    <SognaVirtualList<Message, null>
      ref={listRef}
      {...(mode === "controlled"
        ? { data: controlled }
        : { initialData: initial })}
      context={null}
      messageFlow={flow}
      increaseViewportBy={overscan}
      computeItemKey={({ data }) => data.id}
      {...(identityMode === "id" ? { itemIdentity } : {})}
      {...(groupSize > 0
        ? {
            computeItemGroup: ({ data }: { data: Message }) =>
              groupOfMessage(data),
            GroupHeader,
          }
        : {})}
      {...(scrollerMode === "window" ? { useWindowScroll: true } : {})}
      {...(scrollerMode === "parent" ? { customScrollParent: parent } : {})}
      {...(footerMode === "end" ? { Footer } : {})}
      {...(footerMode === "sticky" ? { StickyFooter: Footer } : {})}
      ItemContent={Row}
      onStartReached={onStartReached}
      onEndReached={() => {
        driver.counters.endReached += 1;
      }}
      style={
        scrollerMode === "own"
          ? { height: "100%", width: "100%", padding: `${scrollerPadding}px 0` }
          : {}
      }
    />
  );

  const banner = (
    <div className="banner" style={{ height: BANNER_HEIGHT }}>
      Content above the list
    </div>
  );

  if (scrollerMode === "window") {
    return (
      <>
        {banner}
        {list}
      </>
    );
  }

  if (scrollerMode === "parent") {
    return (
      <div id="parent" ref={setParent}>
        {banner}
        {parent ? list : null}
      </div>
    );
  }

  return <div id="frame">{list}</div>;
}

const root = createRoot(document.getElementById("root") as HTMLElement);

root.render(
  strict ? (
    <StrictMode>
      <App />
    </StrictMode>
  ) : (
    <App />
  ),
);
