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
 */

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
): ScrollPort {
  /** Where the external viewport's top edge is, in client coordinates. */
  const viewportTop = (external: ExternalScroller) =>
    isWindow(external)
      ? 0
      : external.getBoundingClientRect().top + external.clientTop;

  const externalScrollTop = (external: ExternalScroller) =>
    isWindow(external) ? external.scrollY : external.scrollTop;

  const readScrollTop = () => {
    const root = getRoot();
    if (!root) return 0;

    const external = getExternal();
    if (!external) return root.scrollTop;

    return viewportTop(external) - root.getBoundingClientRect().top;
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

      const external = getExternal();
      if (!external) {
        writeScrollTop(root, top);

        return;
      }

      // Move by the difference rather than computing an absolute offset: it
      // stays correct whatever sits above the list in the scrolling content.
      writeScrollTop(
        external,
        externalScrollTop(external) + (top - readScrollTop()),
      );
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
    addEventListener(type, listener, options) {
      port.eventTarget()?.addEventListener(type, listener, options);
    },
    removeEventListener(type, listener) {
      port.eventTarget()?.removeEventListener(type, listener);
    },
  };

  return port;
}
