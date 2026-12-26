import React, {
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";

import {
  LocationContext,
  MethodsContext,
  RenderedDataContext,
} from "./contexts";
import { createItemMeasurer } from "../engine/dom-adapter";
import type { ItemMeasurer } from "../engine/dom-adapter";
import { createListEngine } from "../engine/engine";
import type { ListEngine, ResolvedPendingScroll } from "../engine/engine";
import { normalizeLocation } from "../engine/list-math";
import { createScrollGestures, isIOS } from "../engine/ios-gestures";
import type { ScrollGestures } from "../engine/ios-gestures";
import { createScrollPort, isWindow } from "../engine/scroll-port";
import type { ExternalScroller, ScrollPort } from "../engine/scroll-port";
import { createSmoothScrollController } from "../engine/smooth-scroll";
import type { SmoothScrollController } from "../engine/smooth-scroll";
import { SognaVirtualListTestingContext } from "../testing/context";
import type {
  AutoscrollToBottom,
  ContextAwareComponent,
  DataWithScrollModifier,
  HeaderWrapperComponent,
  ItemContent,
  ItemLocation,
  ScrollBehavior,
  ScrollElementComponent,
  ScrollModifier,
  SognaVirtualListMethods,
  SognaVirtualListProps,
  VisibleItem,
} from "../types";

// Bundlers replace process.env.NODE_ENV; declared here rather than pulling
// in @types/node for one check.
declare const process: { env?: { NODE_ENV?: string } } | undefined;

const isDevelopment = () =>
  typeof process !== "undefined" && process?.env?.NODE_ENV !== "production";

/** Warned once per page, not once per list. */
let warnedMissingKey = false;
let warnedInlineComponent = false;

// useLayoutEffect warns during SSR; fall back to useEffect on the server.
const useIsomorphicLayoutEffect =
  typeof document !== "undefined" ? useLayoutEffect : useEffect;

const defaultItemContent: ItemContent<unknown, unknown> = ({ index }) => (
  <div>Item {index}</div>
);

const defaultComputeItemKey = <Data, Context>({
  index,
}: {
  data: Data;
  index: number;
  context: Context;
}) => index;

const identity = <Data,>(item: Data) => item;

const noCleanup = () => undefined;

const DefaultWrapper = forwardRef<
  HTMLDivElement,
  {
    style: React.CSSProperties;
    children: React.ReactNode;
  }
>(({ style, children }, ref) => (
  <div ref={ref} style={style}>
    {children}
  </div>
));

DefaultWrapper.displayName = "DefaultVirtualListWrapper";

const StickyHeaderWrapper = forwardRef<
  HTMLDivElement,
  {
    style: React.CSSProperties;
    children: React.ReactNode;
  }
>(({ style, children }, ref) => (
  <div
    ref={ref}
    style={{
      position: "sticky",
      top: 0,
      zIndex: 1,
      ...style,
    }}
  >
    {children}
  </div>
));

StickyHeaderWrapper.displayName = "StickyHeaderWrapper";

const StickyFooterWrapper = forwardRef<
  HTMLDivElement,
  {
    style: React.CSSProperties;
    children: React.ReactNode;
  }
>(({ style, children }, ref) => (
  <div
    ref={ref}
    style={{
      bottom: 0,
      position: "sticky",
      zIndex: 1,
      ...style,
    }}
  >
    {children}
  </div>
));

StickyFooterWrapper.displayName = "StickyFooterWrapper";

/** Compare scroll modifiers semantically so an inline-recreated but
 * equivalent modifier object does not count as a new instruction. */
function scrollModifiersEqual(a: ScrollModifier, b: ScrollModifier): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (typeof a === "string" || typeof b === "string") return a === b;
  if (a.type !== b.type) return false;

  if (a.type === "item-location" && b.type === "item-location") {
    return (
      a.location === b.location && a.purgeItemSizes === b.purgeItemSizes
    );
  }

  if (a.type === "auto-scroll-to-bottom" && b.type === "auto-scroll-to-bottom") {
    return a.autoScroll === b.autoScroll;
  }

  if (a.type === "items-change" && b.type === "items-change") {
    return a.behavior === b.behavior;
  }

  return false;
}

function SognaVirtualListInner<Data, Context>(
  props: SognaVirtualListProps<Data, Context>,
  ref: React.ForwardedRef<SognaVirtualListMethods<Data, Context>>,
) {
  const {
    initialData = [],
    computeItemKey = defaultComputeItemKey<Data, Context>,
    context = null as Context,
    initialLocation: initialLocationProp,
    messageFlow = "top-down",
    shortSizeAlign: shortSizeAlignProp,
    onScroll,
    onRenderedDataChange,
    ItemContent = defaultItemContent as ItemContent<Data, Context>,
    Header = null,
    StickyHeader = null,
    Footer = null,
    StickyFooter = null,
    EmptyPlaceholder = null,
    HeaderWrapper = DefaultWrapper as HeaderWrapperComponent,
    StickyHeaderWrapper:
      StickyHeaderWrapperProp = StickyHeaderWrapper as HeaderWrapperComponent,
    FooterWrapper = DefaultWrapper as HeaderWrapperComponent,
    StickyFooterWrapper:
      StickyFooterWrapperProp = StickyFooterWrapper as HeaderWrapperComponent,
    ScrollElement = "div",
    increaseViewportBy = 0,
    onStartReached,
    onEndReached,
    atTopThreshold,
    atBottomThreshold,
    data: controlledData,
    itemIdentity = identity<Data>,
    enforceStickyFooterAtBottom = false,
    computeItemGroup,
    GroupHeader = null,
    stickyGroupHeader = true,
    style,
    ...restProps
  } = props;

  const {
    useWindowScroll = false,
    customScrollParent = null,
    ...scrollerProps
  } = restProps;

  // What scrolls: an ancestor element, the window, or (null) the list's own
  // root element.
  const externalScroller: ExternalScroller | null =
    customScrollParent ??
    (useWindowScroll && typeof window !== "undefined" ? window : null);
  // Decided from the props alone, not from whether a window exists: the
  // server has none, and the markup it renders must match the client's.
  const scrollsExternally = customScrollParent !== null || useWindowScroll;

  const testingContext = useContext(SognaVirtualListTestingContext);
  const shortSizeAlign =
    shortSizeAlignProp ?? (messageFlow === "bottom-up" ? "bottom" : "top");
  const initialLocation =
    initialLocationProp ??
    (messageFlow === "bottom-up"
      ? ({
          index: "LAST",
          align: "end",
          behavior: "auto",
        } as const)
      : null);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const externalScrollerRef = useRef(externalScroller);
  externalScrollerRef.current = externalScroller;
  const listRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const stickyHeaderRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const stickyFooterRef = useRef<HTMLDivElement | null>(null);

  // Latest-value refs so stable callbacks never close over stale props.
  const contextRef = useRef(context);
  contextRef.current = context;
  const itemIdentityRef = useRef(itemIdentity);
  itemIdentityRef.current = itemIdentity;
  const testingContextRef = useRef(testingContext);
  testingContextRef.current = testingContext;
  const onScrollRef = useRef(onScroll);
  onScrollRef.current = onScroll;
  const onRenderedDataChangeRef = useRef(onRenderedDataChange);
  onRenderedDataChangeRef.current = onRenderedDataChange;
  const onStartReachedRef = useRef(onStartReached);
  onStartReachedRef.current = onStartReached;
  const onEndReachedRef = useRef(onEndReached);
  onEndReachedRef.current = onEndReached;
  const initialLocationRef = useRef(initialLocation);
  initialLocationRef.current = initialLocation;

  const initialLocationAppliedRef = useRef(false);
  const scrollRafRef = useRef<number | null>(null);
  const syncListLayoutRef = useRef<() => void>(() => undefined);
  const headerShiftedRef = useRef(false);
  // Multi-pass settle state: a jump computed from estimated heights lands
  // wrong once real measurements arrive; the flush effect keeps re-applying
  // the live target (bounded) until the geometry stabilizes.
  const settleRef = useRef<{
    kind: "scroll-to" | "follow-bottom";
    getTarget: () => number;
    attempts: number;
  } | null>(null);
  const lastAppliedControlledDataRef = useRef<{
    data: Data[] | null | undefined;
    modifier: ScrollModifier;
  } | null>(null);

  // --- engine, smooth scroll, and item measurer: created exactly once ---
  const engineRef = useRef<ListEngine<Data> | null>(null);
  const portRef = useRef<ScrollPort | null>(null);
  const gesturesRef = useRef<ScrollGestures | null>(null);
  const smoothScrollRef = useRef<SmoothScrollController | null>(null);
  const measurerRef = useRef<ItemMeasurer | null>(null);

  if (engineRef.current === null) {
    const engine = createListEngine<Data>({
      itemIdentity,
      shortSizeAlign,
      increaseViewportBy,
    });

    if (testingContext) {
      engine.setViewportHeight(testingContext.viewportHeight);
    }

    const seed = controlledData?.data ?? initialData ?? [];
    if (seed.length > 0) {
      engine.setData(seed);
    }

    if (controlledData !== undefined) {
      lastAppliedControlledDataRef.current = {
        data: controlledData?.data,
        modifier: controlledData?.scrollModifier,
      };
    }

    engineRef.current = engine;
  }

  const engine = engineRef.current;

  if (portRef.current === null) {
    gesturesRef.current = isIOS() ? createScrollGestures() : null;
    portRef.current = createScrollPort(
      () => scrollerRef.current,
      () => externalScrollerRef.current,
      gesturesRef.current,
      () => syncListLayoutRef.current(),
    );
  }

  // All scroll reads and writes go through the port, in list coordinates —
  // it is the only code that knows whether the root, an ancestor or the
  // window scrolls.
  const port = portRef.current;

  if (smoothScrollRef.current === null) {
    smoothScrollRef.current = createSmoothScrollController(
      () => (scrollerRef.current ? port : null),
      (top) => engine.updateScrollTop(top),
    );
  }

  const smoothScroll = smoothScrollRef.current;

  /** Sync the list container's height/margin styles imperatively so a
   * scrollTop write that follows never clamps against stale geometry. */
  const syncListLayout = useCallback(() => {
    // Usually 0; see `scroll-port.ts`. The list is drawn further up and gives
    // up the same amount of its height, so everything below moves along.
    const shift = port.shift();

    const header = headerRef.current;
    // Left alone otherwise: a custom wrapper may have a transform of its own.
    if (header && (shift !== 0 || headerShiftedRef.current)) {
      header.style.transform = shift === 0 ? "" : `translateY(${-shift}px)`;
      headerShiftedRef.current = shift !== 0;
    }

    const list = listRef.current;
    if (!list) return;

    const topPx = shift === 0 ? "" : `${-shift}px`;
    if (list.style.top !== topPx) {
      list.style.top = topPx;
    }

    const heightPx = `${Math.max(0, engine.totalListHeight() - shift)}px`;
    if (list.style.height !== heightPx) {
      list.style.height = heightPx;
    }

    const marginPx = `${engine.shortListOffset()}px`;
    if (list.style.marginTop !== marginPx) {
      list.style.marginTop = marginPx;
    }
  }, [engine, port]);
  syncListLayoutRef.current = syncListLayout;

  /** Compensate for above-viewport height changes (window resize reflow,
   * late measurements while scrolling up) so content never shifts under the
   * reader. */
  const applyScrollAdjustment = useCallback(() => {
    const adjustment = engine.takeScrollAdjustment();
    if (adjustment === 0) return;

    if (!scrollerRef.current) return;

    syncListLayout();
    port.scrollTop = port.scrollTop + adjustment;
    engine.updateScrollTop(port.scrollTop);
  }, [engine, port, syncListLayout]);

  const applyScrollTarget = useCallback(
    (target: ResolvedPendingScroll | null) => {
      if (!target) return;
      if (!scrollerRef.current) return;

      // Live target getters: follow-bottom chases streaming growth and
      // scroll-to re-resolves as late measurements land during the animation.
      const getTarget =
        target.kind === "follow-bottom"
          ? () => engine.bottomScrollTop()
          : target.kind === "scroll-to" && target.location !== undefined
            ? () => engine.scrollTargetFor(target.location as ItemLocation).top
            : () => target.top;

      // Anchors are exact (both offsets come from the same tree); jumps and
      // bottom-follows may need extra passes as late measurements land.
      const settle =
        target.kind === "anchor"
          ? null
          : { kind: target.kind, getTarget, attempts: 0 };
      settleRef.current = settle;

      const done = target.done;
      smoothScroll.scrollTo(getTarget, target.behavior, (reason) => {
        if (reason === "completed") {
          done?.();

          return;
        }

        // The scroll did not arrive — the user took over, or it was
        // cancelled or superseded. Its settle pass must not finish the job
        // behind the user's back on the next commit. (When superseded, the
        // newer scroll has already installed its own settle state.)
        if (settle !== null && settleRef.current === settle) {
          settleRef.current = null;
        }
      });
    },
    [engine, smoothScroll],
  );

  if (measurerRef.current === null) {
    measurerRef.current = createItemMeasurer({
      onMeasure: (index, height) => {
        engine.measureItem(index, height);
      },
      onAfterResizeBatch: () => {
        // Streaming fast path: repair the scroll position inside the RO
        // callback (pre-paint of this frame) instead of waiting for a React
        // commit — one wrong frame per token is very visible.
        applyScrollAdjustment();

        if (engine.pendingKind() !== "follow-bottom") return;
        if (smoothScroll.scrolling()) {
          // An active smooth scroll already chases a live target.
          engine.clearPendingScroll();

          return;
        }

        syncListLayout();
        applyScrollTarget(engine.resolvePendingScroll());
      },
      getHeightOverride: (element, index) => {
        const testing = testingContextRef.current;
        if (!testing) return undefined;

        const item = engine.getData()[index];

        return testing.getItemHeight?.(item, index) ?? testing.itemHeight;
      },
    });
  }

  const measurer = measurerRef.current;

  // --- React binding ---
  const snapshot = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getServerSnapshot,
  );

  // Keep value-typed engine config in sync (no-ops when nothing changed).
  useIsomorphicLayoutEffect(() => {
    engine.configure({
      itemIdentity,
      shortSizeAlign,
      increaseViewportBy,
      atTopThreshold,
      atBottomThreshold,
    });
  }, [
    engine,
    itemIdentity,
    shortSizeAlign,
    increaseViewportBy,
    atTopThreshold,
    atBottomThreshold,
  ]);

  /** Pull the freshest scrollTop out of the DOM before making decisions —
   * scroll events are rAF-coalesced, so the engine can lag by a frame. */
  const syncScrollTop = useCallback(() => {
    if (!scrollerRef.current) return;

    // A scroller that has just become taller moves back from its end, and iOS
    // reports that move before the new height. Together with the old height,
    // the new position would look like a reader who has left the bottom.
    if (!testingContextRef.current) {
      engine.setViewportHeight(port.viewportHeight());
    }
    engine.updateScrollTop(port.scrollTop);
  }, [engine, port]);

  const handleScroll = useCallback(() => {
    if (testingContextRef.current) {
      // Deterministic in tests: no rAF hop.
      syncScrollTop();

      return;
    }

    if (scrollRafRef.current !== null) return;

    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      syncScrollTop();
    });
  }, [syncScrollTop]);

  const resolveAutoScroll = useCallback(
    (
      changedData: Data[],
      scrollToBottomBehavior?: AutoscrollToBottom<Data, Context>,
    ): ItemLocation | ScrollBehavior | true | null => {
      if (
        scrollToBottomBehavior === false ||
        scrollToBottomBehavior === null ||
        scrollToBottomBehavior === undefined
      ) {
        return null;
      }

      syncScrollTop();
      const currentLocation = engine.getLocation();

      if (typeof scrollToBottomBehavior === "function") {
        const result = scrollToBottomBehavior({
          scrollLocation: currentLocation,
          scrollInProgress: smoothScroll.scrolling(),
          atBottom: currentLocation.isAtBottom,
          data: changedData,
          context: contextRef.current,
        });

        // Explicit checks so the valid item location `0` is not coerced away.
        if (result === false || result === null || result === undefined) {
          return null;
        }

        return result;
      }

      if (!currentLocation.isAtBottom) {
        return null;
      }

      return scrollToBottomBehavior === true ? true : scrollToBottomBehavior;
    },
    [engine, smoothScroll, syncScrollTop],
  );

  const scheduleAutoScroll = useCallback(
    (
      changedData: Data[],
      scrollToBottomBehavior?: AutoscrollToBottom<Data, Context>,
    ) => {
      const result = resolveAutoScroll(changedData, scrollToBottomBehavior);

      if (result === null) return;

      // Custom easing functions and behavior strings mean "follow the
      // bottom"; numbers and objects are explicit item locations.
      if (result !== true && (typeof result === "number" || typeof result === "object")) {
        engine.requestScrollTo(result);

        return;
      }

      engine.armFollowBottom(result === true ? "auto" : result);
    },
    [engine, resolveAutoScroll],
  );

  const scrollToLocation = useCallback(
    (location: ItemLocation) => {
      syncListLayout();

      const target = engine.scrollTargetFor(location);
      applyScrollTarget({ ...target, kind: "scroll-to", location });
    },
    [applyScrollTarget, engine, syncListLayout],
  );

  // --- imperative API (stable identity: everything reads live engine state) ---
  const methods = useMemo<SognaVirtualListMethods<Data, Context>>(
    () => ({
      data: {
        prepend: (data) => {
          if (data.length === 0) return;

          syncScrollTop();
          engine.captureAnchor();
          engine.setData([...data, ...engine.getData()]);
        },
        append: (data, autoscrollToBottom) => {
          if (data.length === 0) return;

          scheduleAutoScroll(data, autoscrollToBottom);
          engine.setData([...engine.getData(), ...data]);
        },
        map: (callbackfn, autoscrollToBottomBehavior) => {
          syncScrollTop();
          const shouldScroll = engine.getLocation().isAtBottom;

          engine.setData(engine.getData().map(callbackfn));

          if (shouldScroll && autoscrollToBottomBehavior) {
            engine.requestScrollTo(
              typeof autoscrollToBottomBehavior === "object"
                ? (autoscrollToBottomBehavior.location() ?? {
                    index: "LAST",
                    align: "end",
                  })
                : {
                    index: "LAST",
                    align: "end",
                    behavior: autoscrollToBottomBehavior,
                  },
            );
          }
        },
        mapWithAnchor: (callbackfn, anchorItemIndex) => {
          syncScrollTop();
          engine.captureAnchor(anchorItemIndex);
          engine.setData(engine.getData().map(callbackfn));
        },
        findAndDelete: (predicate) => {
          const current = engine.getData();
          const deleted = new Set<number>();

          current.forEach((item, index) => {
            if (predicate(item, index)) {
              deleted.add(index);
            }
          });

          if (deleted.size === 0) return;

          syncScrollTop();

          // Anchor the first visible item that survives the deletion.
          const firstVisible = engine.getLocation().firstVisibleItemIndex;
          let anchorIndex = firstVisible;
          while (anchorIndex < current.length && deleted.has(anchorIndex)) {
            anchorIndex += 1;
          }
          if (anchorIndex >= current.length) {
            anchorIndex = firstVisible;
            while (anchorIndex >= 0 && deleted.has(anchorIndex)) {
              anchorIndex -= 1;
            }
          }
          if (anchorIndex >= 0 && anchorIndex < current.length) {
            engine.captureAnchor(anchorIndex);
          }

          engine.setData(current.filter((_, index) => !deleted.has(index)));
        },
        findIndex: (predicate) => engine.getData().findIndex(predicate),
        find: (predicate) => engine.getData().find(predicate),
        replace: (data, options) => {
          if (options?.initialLocation) {
            engine.requestScrollTo(options.initialLocation);
          }

          engine.setData(data, {
            purgeSizes: options?.purgeItemSizes,
            suppressMeasureReactions: options?.suppressItemMeasure,
          });
        },
        insert: (data, offset, autoscrollToBottom) => {
          if (data.length === 0) return;

          syncScrollTop();
          const current = engine.getData();
          const normalizedOffset = Math.max(
            0,
            Math.min(offset, current.length),
          );

          if (
            normalizedOffset <= engine.getLocation().lastVisibleItemIndex
          ) {
            engine.captureAnchor();
          } else {
            scheduleAutoScroll(data, autoscrollToBottom);
          }

          engine.setData([
            ...current.slice(0, normalizedOffset),
            ...data,
            ...current.slice(normalizedOffset),
          ]);
        },
        deleteRange: (offset, count) => {
          if (count <= 0) return;

          syncScrollTop();
          const current = engine.getData();

          // Anchor the first visible item outside the deleted range.
          const firstVisible = engine.getLocation().firstVisibleItemIndex;
          let anchorIndex = firstVisible;
          if (anchorIndex >= offset && anchorIndex < offset + count) {
            anchorIndex =
              offset + count < current.length ? offset + count : offset - 1;
          }
          if (anchorIndex >= 0 && anchorIndex < current.length) {
            engine.captureAnchor(anchorIndex);
          }

          engine.setData([
            ...current.slice(0, offset),
            ...current.slice(offset + count),
          ]);
        },
        batch: (callback, autoscrollToBottom) => {
          engine.transaction(callback);

          if (autoscrollToBottom) {
            scheduleAutoScroll([], autoscrollToBottom);
          }
        },
        get: () => engine.getData(),
        getCurrentlyRendered: () => engine.getSnapshot().renderedData.slice(),
        removeFromStart: (count) => {
          if (count <= 0) return;

          syncScrollTop();
          const current = engine.getData();

          if (count < current.length) {
            // Anchor the first surviving visible item.
            engine.captureAnchor(
              Math.max(engine.getLocation().firstVisibleItemIndex, count),
            );
          }

          engine.setData(current.slice(count));
        },
      },
      scrollToItem: scrollToLocation,
      scrollIntoView: (location) => {
        if (!scrollerRef.current) return;

        // normalizeLocation resolves "LAST" and negative indices and clamps.
        const normalized = normalizeLocation(
          location,
          engine.getData().length - 1,
        );
        const itemTop = engine.scrollerOffsetOf(normalized.index);
        const itemHeight = engine.heightOf(normalized.index);
        // Sticky chrome obscures parts of the viewport; in-flow header/footer
        // do not.
        const chrome = engine.chromeHeights();
        const scrollTop = port.scrollTop;
        const viewportTop = scrollTop + chrome.stickyHeader;
        const viewportBottom =
          scrollTop + port.viewportHeight() - chrome.stickyFooter;

        if (itemTop < viewportTop || itemTop + itemHeight > viewportBottom) {
          scrollToLocation(location);
        }
      },
      scrollerElement: () => port.scrollingElement() as HTMLDivElement | null,
      getScrollLocation: () => {
        syncScrollTop();

        return engine.getLocation();
      },
      cancelSmoothScroll: () => smoothScroll.cancel(),
      height: (item) => {
        const index = engine.indexOfIdentity(itemIdentityRef.current(item));

        return index === -1 ? 0 : engine.heightOf(index);
      },
      keepInPlace: (element, change) => {
        if (!listRef.current?.contains(element)) {
          change();

          return;
        }

        // The reader is acting on something they can see; an animation still
        // on its way to the bottom would carry it off.
        smoothScroll.cancel();
        const before = element.getBoundingClientRect().top;

        engine.setMeasureReactionsPaused(true);
        try {
          flushSync(change);
          // ResizeObserver would report the new heights only later in the
          // frame. Measuring now, and committing the new row offsets, lets
          // the correction below see the final layout before anything paints.
          flushSync(() => measurer.measureWhere(() => true));
        } finally {
          engine.setMeasureReactionsPaused(false);
        }

        // A scroll target the change itself asked for has been applied by
        // now; do not let later commits keep chasing it.
        settleRef.current = null;
        syncListLayout();

        if (element.isConnected) {
          const moved = element.getBoundingClientRect().top - before;
          if (moved !== 0) port.scrollTop = port.scrollTop + moved;
        }

        engine.updateScrollTop(port.scrollTop);
      },
    }),
    [
      engine,
      measurer,
      port,
      scheduleAutoScroll,
      scrollToLocation,
      smoothScroll,
      syncListLayout,
      syncScrollTop,
    ],
  );

  useImperativeHandle(ref, () => methods, [methods]);

  // Without computeItemKey rows are keyed by index, so every prepend shifts
  // every key and React remounts every visible row: state inside a row is
  // lost and the rows are measured again.
  const keyMissing = props.computeItemKey === undefined;
  useEffect(() => {
    if (!keyMissing || warnedMissingKey || !isDevelopment()) return;

    warnedMissingKey = true;
    console.warn(
      "sogna-virtual-list: no computeItemKey was given, so rows are keyed by " +
        "index and remount whenever items are prepended or removed. Pass " +
        "computeItemKey={({ data }) => data.id}.",
    );
  }, [keyMissing]);

  // Development hint: a function written inline in JSX is a new component type
  // on every render, so React remounts all rows each time. The same source
  // text tells it from a deliberate switch to another component; the count
  // leaves room for a hot reload, which also creates the function again.
  const lastItemContent = useRef(ItemContent);
  const inlineRenders = useRef(0);
  useEffect(() => {
    const last = lastItemContent.current;
    lastItemContent.current = ItemContent;
    if (warnedInlineComponent || last === ItemContent || !isDevelopment()) return;
    if (typeof last !== "function" || String(last) !== String(ItemContent)) return;

    inlineRenders.current += 1;
    if (inlineRenders.current < 3) return;

    warnedInlineComponent = true;
    console.warn(
      "sogna-virtual-list: ItemContent is a new function on every render. It " +
        "is used as a component, so all rows remount each time: fields lose " +
        "the focus and embedded apps reload. Define it outside your " +
        "component and pass changing values through `context`.",
    );
  }, [ItemContent]);

  useEffect(() => {
    const target = port.eventTarget();
    if (!target) return;

    return gesturesRef.current?.attach(target, port.scrollerTop);
  }, [externalScroller, port]);

  // With an external scroller the scroll events come from it, not from the
  // root element's `onScroll`.
  useEffect(() => {
    if (!externalScroller) return;

    externalScroller.addEventListener("scroll", handleScroll, {
      passive: true,
    });

    return () => {
      externalScroller.removeEventListener("scroll", handleScroll);
    };
  }, [externalScroller, handleScroll]);

  // --- controlled data ---
  const applyControlledData = useCallback(
    (next: DataWithScrollModifier<Data> | null | undefined) => {
      const nextData = next?.data ?? [];
      const modifier = next?.scrollModifier;

      syncScrollTop();

      if (!modifier) {
        engine.setData(nextData);

        return;
      }

      if (modifier === "prepend") {
        engine.captureAnchor();
        engine.setData(nextData);

        return;
      }

      if (modifier === "remove-from-start") {
        // Trimming happens above the viewport in practice; anchoring the
        // first visible item keeps the view still. If it was trimmed away the
        // anchor dissolves and no repair happens.
        engine.captureAnchor();
        engine.setData(nextData);

        return;
      }

      if (modifier === "remove-from-end") {
        engine.setData(nextData);

        return;
      }

      if (modifier.type === "item-location") {
        engine.requestScrollTo(modifier.location);
        engine.setData(nextData, { purgeSizes: modifier.purgeItemSizes });

        return;
      }

      if (modifier.type === "auto-scroll-to-bottom") {
        scheduleAutoScroll(
          nextData,
          modifier.autoScroll as AutoscrollToBottom<Data, Context>,
        );
        engine.setData(nextData);

        return;
      }

      if (modifier.type === "items-change") {
        const wasAtBottom = engine.getLocation().isAtBottom;

        engine.setData(nextData);

        if (!wasAtBottom) return;

        engine.requestScrollTo(
          typeof modifier.behavior === "object"
            ? (modifier.behavior.location() ?? {
                index: "LAST",
                align: "end",
              })
            : {
                index: "LAST",
                align: "end",
                behavior: modifier.behavior,
              },
        );
      }
    },
    [engine, scheduleAutoScroll, syncScrollTop],
  );

  useIsomorphicLayoutEffect(() => {
    if (controlledData === undefined) return;

    const lastApplied = lastAppliedControlledDataRef.current;

    // The instruction is the data array identity plus the modifier's
    // semantics — a parent re-render recreating the `{ data }` wrapper around
    // the same array must not re-apply the scroll modifier.
    if (
      lastApplied &&
      lastApplied.data === controlledData?.data &&
      scrollModifiersEqual(lastApplied.modifier, controlledData?.scrollModifier)
    ) {
      return;
    }

    lastAppliedControlledDataRef.current = {
      data: controlledData?.data,
      modifier: controlledData?.scrollModifier,
    };

    applyControlledData(controlledData);
  }, [applyControlledData, controlledData]);

  // --- change notification callbacks ---
  useEffect(() => {
    onRenderedDataChangeRef.current?.(snapshot.renderedData.slice() as Data[]);
  }, [snapshot.renderedData]);

  useEffect(() => {
    onScrollRef.current?.(snapshot.location);
  }, [snapshot.location]);

  // Edge-triggered start/end callbacks: fire on entering the zone, re-arm on
  // leaving it. Prepend compensation moves the viewport out of the top zone,
  // so applying a loaded history page re-arms without refiring — the classic
  // infinite-history-loop bug cannot happen.
  const startReachedArmedRef = useRef(true);
  const endReachedArmedRef = useRef(true);
  useEffect(() => {
    // Read the live location rather than this render's snapshot: on mount the
    // first render still sits at scrollTop 0, while the layout effects that
    // ran since have already jumped a bottom-up list to its end. Going by the
    // snapshot would report the start as reached on every chat open.
    const location = engine.getLocation();
    const hasItems = snapshot.data.length > 0;

    if (location.isAtTop && hasItems) {
      if (startReachedArmedRef.current && onStartReachedRef.current) {
        startReachedArmedRef.current = false;
        onStartReachedRef.current(location.firstVisibleItemIndex);
      }
    } else {
      startReachedArmedRef.current = true;
    }

    if (location.isAtBottom && hasItems) {
      if (endReachedArmedRef.current && onEndReachedRef.current) {
        endReachedArmedRef.current = false;
        onEndReachedRef.current(location.lastVisibleItemIndex);
      }
    } else {
      endReachedArmedRef.current = true;
    }
  }, [engine, snapshot.location, snapshot.data]);

  // --- viewport measurement ---
  useIsomorphicLayoutEffect(() => {
    const element = scrollerRef.current;
    if (!element) return;

    const updateViewport = () => {
      engine.setViewportHeight(
        testingContextRef.current?.viewportHeight ?? port.viewportHeight(),
      );
      // Padding on the root element is scrollable space around the list.
      const style = getComputedStyle(element);
      engine.setChromeHeight("paddingTop", parseFloat(style.paddingTop) || 0);
      engine.setChromeHeight("paddingBottom", parseFloat(style.paddingBottom) || 0);
      // A different scroller, or a resized one, also means a different
      // position in list coordinates.
      engine.updateScrollTop(port.scrollTop);
    };

    updateViewport();

    if (testingContextRef.current) return;

    if (externalScroller && isWindow(externalScroller)) {
      externalScroller.addEventListener("resize", updateViewport);

      return () => {
        externalScroller.removeEventListener("resize", updateViewport);
      };
    }

    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(updateViewport);
    observer.observe(externalScroller ?? element);

    return () => {
      observer.disconnect();
    };
  }, [engine, externalScroller, port, testingContext]);

  // --- header/footer chrome measurement ---
  useIsomorphicLayoutEffect(() => {
    const observeStaticElement = (
      element: HTMLDivElement | null,
      part: "header" | "stickyHeader" | "footer" | "stickyFooter",
    ) => {
      if (!element) {
        engine.setChromeHeight(part, 0);

        return noCleanup;
      }

      const measure = () =>
        engine.setChromeHeight(part, element.getBoundingClientRect().height);
      measure();

      if (typeof ResizeObserver === "undefined") return noCleanup;

      const observer = new ResizeObserver(measure);
      observer.observe(element);

      return () => observer.disconnect();
    };

    const cleanup = [
      observeStaticElement(headerRef.current, "header"),
      observeStaticElement(stickyHeaderRef.current, "stickyHeader"),
      observeStaticElement(footerRef.current, "footer"),
      observeStaticElement(stickyFooterRef.current, "stickyFooter"),
    ];

    return () => {
      cleanup.forEach((run) => run());
    };
  }, [engine, Header, StickyHeader, Footer, StickyFooter]);

  // --- initial location (declared before the flush effect on purpose) ---
  const hasData = snapshot.data.length > 0;
  useIsomorphicLayoutEffect(() => {
    if (initialLocationAppliedRef.current) return;

    const location = initialLocationRef.current;
    if (location === null || !hasData) return;

    initialLocationAppliedRef.current = true;
    engine.requestScrollTo(location);
  }, [engine, hasData]);

  // --- flush: runs on every commit, before paint ---
  // Row ref callbacks have already run (React invokes them before layout
  // effects in the same commit), so the engine holds real measured heights
  // here — anchor deltas are computed from post-measurement geometry, never
  // from stale DOM scrollHeight.
  useIsomorphicLayoutEffect(() => {
    // Rows are measured when they mount. A row that stays mounted but lost
    // its measured height (its identity changed in a way the engine could not
    // carry the height across) would otherwise keep an estimate until it
    // happens to resize.
    measurer.measureWhere((index) => index !== -1 && !engine.isMeasured(index));

    syncListLayout();
    applyScrollAdjustment();
    applyScrollTarget(engine.resolvePendingScroll());

    // Settle pass: re-apply the live target while late measurements keep
    // shifting the geometry.
    const settle = settleRef.current;
    if (!settle || smoothScroll.scrolling()) return;

    // Stop chasing the bottom the moment the user is no longer there.
    if (settle.kind === "follow-bottom" && !engine.getLocation().isAtBottom) {
      settleRef.current = null;

      return;
    }

    if (!scrollerRef.current) return;

    const target = settle.getTarget();

    if (Math.abs(target - port.scrollTop) <= 1 || settle.attempts >= 8) {
      settleRef.current = null;

      return;
    }

    settle.attempts += 1;
    port.scrollTop = target;
    engine.updateScrollTop(port.scrollTop);
  });

  // Prune measurer callbacks for keys that left the window.
  const activeKeys = useMemo(() => {
    const keys = new Set<React.Key>();

    for (const item of snapshot.visibleItems) {
      keys.add(
        computeItemKey({
          data: item.data as Data,
          index: item.index,
          context: contextRef.current,
        }),
      );
    }

    return keys;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.visibleItems, computeItemKey]);

  useEffect(() => {
    measurer.prune(activeKeys);
  }, [measurer, activeKeys]);

  // --- unmount cleanup ---
  useEffect(() => {
    return () => {
      smoothScroll.cancel();

      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [smoothScroll]);

  // --- group headers ---
  const [stickyGroupHeight, setStickyGroupHeight] = useState(0);
  const stickyGroupRef = useRef<HTMLDivElement | null>(null);

  const groupingEnabled = GroupHeader !== null && computeItemGroup !== undefined;
  const groupOf = (data: Data, index: number): React.Key | null =>
    computeItemGroup?.({ data, index, context }) ?? null;
  /** An item starts a group when the item before it is in another one. */
  const startsGroup = (item: VisibleItem<Data>) => {
    const group = groupOf(item.data, item.index);
    if (group === null) return false;

    return (
      item.prevData === null ||
      !Object.is(group, groupOf(item.prevData, item.index - 1))
    );
  };

  // The header pinned to the top belongs to the group of the row under the
  // viewport's top edge. It is not shown while that group's own inline header
  // is still on screen, and the next group's inline header pushes it out
  // instead of sliding underneath it.
  let stickyGroup: {
    group: React.Key;
    item: VisibleItem<Data>;
    push: number;
  } | null = null;

  if (groupingEnabled && stickyGroupHeader) {
    const top = engine.visibleListTop();
    const items = snapshot.visibleItems;
    let currentAt = -1;

    for (let i = 0; i < items.length; i += 1) {
      if ((items[i] as VisibleItem<Data>).offset > top + 0.5) break;
      currentAt = i;
    }

    const current = currentAt === -1 ? null : (items[currentAt] as VisibleItem<Data>);
    const group = current ? groupOf(current.data, current.index) : null;
    const inlineHeaderOnScreen =
      current !== null && startsGroup(current) && current.offset >= top - 0.5;

    if (current !== null && group !== null && !inlineHeaderOnScreen) {
      let push = 0;

      for (let i = currentAt + 1; i < items.length; i += 1) {
        const next = items[i] as VisibleItem<Data>;

        if (startsGroup(next)) {
          push = Math.min(0, next.offset - top - stickyGroupHeight);
          break;
        }
      }

      stickyGroup = { group, item: current, push };
    }
  }

  const stickyGroupShown = stickyGroup !== null;
  useIsomorphicLayoutEffect(() => {
    const element = stickyGroupRef.current;
    if (!element) return;

    const measure = () =>
      setStickyGroupHeight(element.getBoundingClientRect().height);
    measure();

    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => observer.disconnect();
  }, [stickyGroupShown]);

  const stickyHeaderHeight = engine.chromeHeights().stickyHeader;

  const ScrollTag = ScrollElement as ScrollElementComponent<Context> | "div";
  const renderedContext = context;
  const Empty = EmptyPlaceholder as ContextAwareComponent<Context> | null;
  const listContentVisible = snapshot.data.length > 0;

  return (
    <MethodsContext.Provider value={methods as SognaVirtualListMethods}>
      <LocationContext.Provider value={snapshot.location}>
        <RenderedDataContext.Provider
          value={snapshot.renderedData as unknown[]}
        >
          <ScrollTag
            {...scrollerProps}
            ref={scrollerRef}
            data-testid="sogna-virtual-list-scroller"
            onScroll={scrollsExternally ? undefined : handleScroll}
            style={{
              boxSizing: "border-box",
              // With an external scroller the root is a plain block in
              // someone else's scrolling content.
              ...(scrollsExternally
                ? null
                : { overflowY: "auto", overscrollBehavior: "contain" }),
              ...style,
            }}
            {...(ScrollTag === "div" ? {} : { context: renderedContext })}
          >
            {!listContentVisible && Empty ? (
              <Empty context={renderedContext} />
            ) : null}

            {Header ? (
              <HeaderWrapper
                ref={headerRef}
                style={{
                  overflowAnchor: "none",
                }}
              >
                <Header context={renderedContext} />
              </HeaderWrapper>
            ) : null}

            {StickyHeader ? (
              <StickyHeaderWrapperProp
                ref={stickyHeaderRef}
                style={{
                  overflowAnchor: "none",
                }}
              >
                <StickyHeader context={renderedContext} />
              </StickyHeaderWrapperProp>
            ) : null}

            {stickyGroup && GroupHeader ? (
              // Zero-height and sticky: it takes no room in the scrolling
              // content, and its child overflows downward over the rows.
              <div
                data-testid="sogna-virtual-list-sticky-group"
                style={{
                  height: 0,
                  overflowAnchor: "none",
                  position: "sticky",
                  top: stickyHeaderHeight,
                  zIndex: 1,
                }}
              >
                <div
                  ref={stickyGroupRef}
                  style={{
                    transform: stickyGroup.push
                      ? `translateY(${stickyGroup.push}px)`
                      : undefined,
                  }}
                >
                  <GroupHeader
                    context={renderedContext}
                    data={stickyGroup.item.data}
                    group={stickyGroup.group}
                    index={stickyGroup.item.index}
                    sticky
                  />
                </div>
              </div>
            ) : null}

            {listContentVisible ? (
              <div
                ref={listRef}
                data-testid="sogna-virtual-list-list"
                style={{
                  boxSizing: "content-box",
                  height: snapshot.totalListHeight,
                  marginTop: snapshot.shortListOffset,
                  minHeight: enforceStickyFooterAtBottom
                    ? Math.max(
                        0,
                        snapshot.viewportHeight -
                          snapshot.listStartOffset -
                          snapshot.listEndOffset,
                      )
                    : undefined,
                  overflowAnchor: "none",
                  position: "relative",
                  transition:
                    shortSizeAlign === "bottom-smooth"
                      ? "margin-top 0.2s ease-out"
                      : undefined,
                }}
              >
                {snapshot.visibleItems.map((item) => {
                  const key = computeItemKey({
                    data: item.data as Data,
                    index: item.index,
                    context: renderedContext,
                  });

                  return (
                    <div
                      key={key}
                      ref={measurer.refFor(key)}
                      data-index={item.index}
                      data-known-size={item.height}
                      style={{
                        left: 0,
                        overflowAnchor: "none",
                        position: "absolute",
                        top: item.offset,
                        width: "100%",
                      }}
                    >
                      {groupingEnabled && GroupHeader && startsGroup(item) ? (
                        // Inside the row, so its height is measured with it.
                        <GroupHeader
                          context={renderedContext}
                          data={item.data as Data}
                          group={groupOf(item.data, item.index) as React.Key}
                          index={item.index}
                          sticky={false}
                        />
                      ) : null}
                      <ItemContent
                        context={renderedContext}
                        data={item.data as Data}
                        index={item.index}
                        nextData={item.nextData as Data | null}
                        prevData={item.prevData as Data | null}
                      />
                    </div>
                  );
                })}
              </div>
            ) : null}

            {Footer ? (
              <FooterWrapper
                ref={footerRef}
                style={{
                  overflowAnchor: "none",
                }}
              >
                <Footer context={renderedContext} />
              </FooterWrapper>
            ) : null}

            {StickyFooter ? (
              <StickyFooterWrapperProp
                ref={stickyFooterRef}
                style={{
                  overflowAnchor: "none",
                }}
              >
                <StickyFooter context={renderedContext} />
              </StickyFooterWrapperProp>
            ) : null}
          </ScrollTag>
        </RenderedDataContext.Provider>
      </LocationContext.Provider>
    </MethodsContext.Provider>
  );
}

export const SognaVirtualList = forwardRef(SognaVirtualListInner) as <
  Data,
  Context,
>(
  props: SognaVirtualListProps<Data, Context> & {
    ref?: React.Ref<SognaVirtualListMethods<Data, Context>>;
  },
) => React.ReactElement;
