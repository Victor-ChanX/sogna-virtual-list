/**
 * The one place that knows *what* actually scrolls.
 *
 * By default the list owns its scroller: the root element has
 * `overflow-y: auto` and scroll positions are its `scrollTop`. With an
 * external scroller — the window, or an ancestor element the caller passes —
 * the root is a plain block inside someone else's scrolling content, usually
 * with other content above it.
 *
 * The port hides that difference behind list coordinates: `scrollTop` is 0
 * when the list's top edge sits on the viewport's top edge, positive once the
 * list has scrolled past it, and negative while the list still starts below
 * it. Everything downstream (the engine, smooth scrolling, scroll repair)
 * works in those coordinates and never needs to know which mode is active.
 *
 * On iOS it hides one more thing. While a gesture moves the scroller, writing
 * a position has no effect (see `ios-gestures.ts`). The port then keeps the
 * difference as a `shift`: the content is drawn that much further up, which
 * looks the same as having scrolled. Once the scroller is at rest, the shift
 * is traded for a real scroll position, and again nothing moves on screen.
 */

import type { ScrollGestures } from "./ios-gestures";

export type ExternalScroller = HTMLElement | Window;

/** The slice of the DOM scrolling surface the list reads and writes. */
export interface ScrollSurface {
  scrollTop: number;
  scrollTo?: (options: { top: number; behavior: "instant" }) => void;
  addEventListener(
    type: string,
    listener: EventListener,
    options?: AddEventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListener): void;
}

export interface ScrollPort extends ScrollSurface {
  scrollTo: (options: { top: number; behavior: "instant" }) => void;
  /** Height of the scrolling viewport, in pixels. */
  viewportHeight: () => number;
  /** The element or window that receives scroll and input events. */
  eventTarget: () => HTMLElement | Window | null;
  /** The element that scrolls — what `scrollerElement()` reports. */
  scrollingElement: () => HTMLElement | null;
  /** How many pixels further up the content has to be drawn; 0 at rest. */
  shift: () => number;
  /** Position of the scroller itself, whatever it contains. */
  scrollerTop: () => number;
}

export function isWindow(target: ExternalScroller): target is Window {
  // `window.window === window`; elements have no such property. Unlike
  // `instanceof Window` this also holds for a window from another realm
  // (an iframe) and in jsdom.
  return (target as Window).window === target;
}

function writeScrollTop(target: ExternalScroller | HTMLElement, top: number) {
  if (typeof target.scrollTo === "function") {
    // Always instant: "auto" would honor CSS `scroll-behavior: smooth` and
    // start a native animation the list does not know about.
    target.scrollTo({ top, behavior: "instant" });
  } else if (!isWindow(target)) {
    target.scrollTop = top;
  }
}

export function createScrollPort(
  getRoot: () => HTMLElement | null,
  getExternal: () => ExternalScroller | null,
  gestures: ScrollGestures | null = null,
  /** Called when `shift` has changed, to draw the content accordingly. */
  onShift: () => void = () => undefined,
): ScrollPort {
  let shift = 0;

  /** Where the external viewport's top edge is, in client coordinates. */
  const viewportTop = (external: ExternalScroller) =>
    isWindow(external)
      ? 0
      : external.getBoundingClientRect().top + external.clientTop;

  const externalScrollTop = (external: ExternalScroller) =>
    isWindow(external) ? external.scrollY : external.scrollTop;

  const scrollerTop = () => {
    const external = getExternal();

    return external ? externalScrollTop(external) : (getRoot()?.scrollTop ?? 0);
  };

  /** Last position the scroller can rest at. */
  const maxScrollerTop = () => {
    const element = port.scrollingElement();

    return element ? Math.max(0, element.scrollHeight - port.viewportHeight()) : 0;
  };

  /** How far iOS has pulled the scroller past its first or last position. */
  const overscroll = () => {
    if (gestures === null) return 0;

    const top = scrollerTop();

    return top - Math.max(0, Math.min(top, maxScrollerTop()));
  };

  // Past an edge, this is the position the scroller will bounce back to:
  // where the content is heading, and what a correction has to start from.
  const readScrollTop = () => {
    const root = getRoot();
    if (!root) return 0;

    const external = getExternal();
    const top = external
      ? viewportTop(external) - root.getBoundingClientRect().top
      : root.scrollTop;

    return top + shift - overscroll();
  };

  const settleShift = () => {
    if (shift !== 0) port.scrollTo({ top: readScrollTop(), behavior: "instant" });
  };

  const port: ScrollPort = {
    get scrollTop() {
      return readScrollTop();
    },
    set scrollTop(top: number) {
      port.scrollTo({ top, behavior: "instant" });
    },
    scrollTo({ top }) {
      const root = getRoot();
      if (!root) return;

      if (gestures?.active()) {
        const resting = scrollerTop() - overscroll();
        // Stay within what can be reached once the shift is a scroll position:
        // not before the start, and the end has to be left on screen.
        const change = Math.max(
          -(resting + shift),
          Math.min(top - readScrollTop(), Math.max(0, maxScrollerTop() - resting)),
        );
        if (change === 0) return;

        shift += change;
        onShift();
        gestures.whenAtRest(settleShift);

        return;
      }

      if (shift !== 0) {
        shift = 0;
        onShift();
      }

      const external = getExternal();
      if (external) {
        // Move by the difference rather than computing an absolute offset: it
        // stays correct whatever sits above the list in the scrolling content.
        writeScrollTop(
          external,
          externalScrollTop(external) + (top - readScrollTop()),
        );
      } else {
        writeScrollTop(root, top);
      }

      gestures?.wrote(scrollerTop());
    },
    viewportHeight() {
      const external = getExternal();

      if (!external) return getRoot()?.clientHeight ?? 0;

      return isWindow(external)
        ? external.document.documentElement.clientHeight
        : external.clientHeight;
    },
    eventTarget() {
      return getExternal() ?? getRoot();
    },
    scrollingElement() {
      const external = getExternal();

      if (!external) return getRoot();

      return isWindow(external)
        ? ((external.document.scrollingElement as HTMLElement | null) ??
            external.document.documentElement)
        : external;
    },
    shift: () => shift,
    scrollerTop,
    addEventListener(type, listener, options) {
      port.eventTarget()?.addEventListener(type, listener, options);
    },
    removeEventListener(type, listener) {
      port.eventTarget()?.removeEventListener(type, listener);
    },
  };

  return port;
}
