/**
 * iOS moves a scroller by itself while a finger drags it, during the momentum
 * that follows, and while it bounces back at an edge. A `scrollTop` written in
 * the meantime shows for a frame at most; then the gesture puts its own next
 * position in its place. This tells the scroll port when that is going on, so
 * that it can hold its writes back until the scroller is at rest.
 *
 * All browsers on iOS and iPadOS share the engine; none of the others do this.
 */

/** Momentum fires a scroll event nearly every frame, even as it fades out. */
const REST_MS = 150;

export interface ScrollGestures {
  /** Whether the browser is moving the scroller right now. */
  active(): boolean;
  /**
   * Report a position the list has written itself, so that the scroll event
   * it causes is not taken for the reader's.
   */
  wrote(top: number): void;
  /** Run once, as soon as the scroller is at rest. The last callback wins. */
  whenAtRest(callback: () => void): void;
  /** Follow the gestures on a scroller. Returns the cleanup. */
  attach(target: EventTarget, readTop: () => number): () => void;
}

export function isIOS(): boolean {
  // A property that only WebKit on iOS knows. The user agent does not help:
  // an iPad presents itself as a Mac.
  return (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("-webkit-touch-callout", "none")
  );
}

export function createScrollGestures(
  now: () => number = () => performance.now(),
): ScrollGestures {
  let touching = false;
  let lastMove = Number.NEGATIVE_INFINITY;
  let written: number | null = null;
  let waiting: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const active = () => touching || now() - lastMove < REST_MS;

  const wait = () => {
    clearTimeout(timer);
    if (waiting === null) return;

    timer = setTimeout(() => {
      // While a finger is down there is nothing to poll for; lifting it
      // starts the wait again.
      if (touching) return;
      if (active()) {
        wait();

        return;
      }

      const callback = waiting;
      waiting = null;
      callback?.();
    }, REST_MS);
  };

  return {
    active,
    wrote(top) {
      written = top;
    },
    whenAtRest(callback) {
      waiting = callback;
      wait();
    },
    attach(target, readTop) {
      const onTouchEnd = (event: Event) => {
        if ((event as TouchEvent).touches?.length > 0) return;

        event.currentTarget?.removeEventListener("touchend", onTouchEnd);
        event.currentTarget?.removeEventListener("touchcancel", onTouchEnd);
        touching = false;
        wait();
      };
      const onTouchStart = (event: Event) => {
        touching = true;
        // On the touched element itself: if its row leaves the list during the
        // drag, the end of the touch is still sent there but no longer bubbles
        // up to the scroller.
        event.target?.addEventListener("touchend", onTouchEnd);
        event.target?.addEventListener("touchcancel", onTouchEnd);
      };
      const onScroll = () => {
        // Also covers a drag that began inside an iframe, which this page
        // sees no touch events of.
        if (!touching && written !== null && Math.abs(readTop() - written) <= 1) return;

        lastMove = now();
        wait();
      };

      target.addEventListener("touchstart", onTouchStart, { passive: true });
      target.addEventListener("scroll", onScroll, { passive: true });

      return () => {
        target.removeEventListener("touchstart", onTouchStart);
        target.removeEventListener("scroll", onScroll);
        clearTimeout(timer);
        touching = false;
        lastMove = Number.NEGATIVE_INFINITY;
        waiting = null;
      };
    },
  };
}
