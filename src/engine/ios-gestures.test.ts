import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createScrollGestures } from "./ios-gestures";
import type { ScrollGestures } from "./ios-gestures";
import { createScrollPort } from "./scroll-port";

const REST = 150;

/** A 400 px scroller with 5000 px of content, moved like iOS moves it. */
function setup() {
  const root = document.createElement("div");
  const row = document.createElement("div");
  root.append(row);
  document.body.append(root);

  let content = 5000;
  let top = 1000;
  Object.defineProperties(root, {
    clientHeight: { value: 400 },
    scrollHeight: { get: () => content },
    scrollTop: { get: () => top, set: (value: number) => { top = value; } },
  });
  // A write clamps, the browser's own movement does not.
  root.scrollTo = ((options: { top: number }) => {
    top = Math.max(0, Math.min(options.top, content - 400));
    // Browsers send the event with the next frame.
    setTimeout(() => root.dispatchEvent(new Event("scroll")), 16);
  }) as typeof root.scrollTo;

  const gestures: ScrollGestures = createScrollGestures(() => Date.now());
  const onShift = vi.fn();
  const port = createScrollPort(() => root, () => null, gestures, onShift);
  const detach = gestures.attach(root, port.scrollerTop);

  return {
    root, row, port, gestures, onShift, detach,
    raw: () => top,
    /** Content height as the list lays it out: without what is shifted. */
    resize: (total: number) => { content = total - port.shift(); },
    move(to: number) {
      top = to;
      root.dispatchEvent(new Event("scroll"));
    },
    touch: (type: string, target: EventTarget = row) =>
      target.dispatchEvent(new Event(type, { bubbles: true })),
  };
}

describe("scroll writes during an iOS gesture", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("writes directly while the scroller is at rest", () => {
    const { port, raw } = setup();

    port.scrollTop = 1500;

    expect(raw()).toBe(1500);
    expect(port.shift()).toBe(0);
  });

  it("holds a write back during a drag and trades it for a position at rest", () => {
    const list = setup();
    list.touch("touchstart");
    list.move(900);

    list.resize(8000);
    list.port.scrollTop += 3000;

    // The scroller is left alone; the content is drawn further up instead.
    expect(list.raw()).toBe(900);
    expect(list.port.shift()).toBe(3000);
    expect(list.port.scrollTop).toBe(3900);

    // The finger keeps going, and the position follows it.
    list.move(850);
    expect(list.port.scrollTop).toBe(3850);

    list.touch("touchend");
    vi.advanceTimersByTime(REST);

    expect(list.port.shift()).toBe(0);
    expect(list.raw()).toBe(3850);
    expect(list.port.scrollTop).toBe(3850);
  });

  it("waits for the momentum after the finger has left", () => {
    const list = setup();
    list.touch("touchstart");
    list.move(900);
    list.touch("touchend");
    list.port.scrollTop += 100;

    for (let top = 880; top > 700; top -= 20) {
      vi.advanceTimersByTime(REST - 1);
      list.move(top);
      expect(list.port.shift()).toBe(100);
    }

    vi.advanceTimersByTime(REST);
    expect(list.port.shift()).toBe(0);
    expect(list.raw()).toBe(820);
  });

  it("does not wait forever for a finger that rests without moving", () => {
    const list = setup();
    list.touch("touchstart");
    list.port.scrollTop += 100;

    vi.advanceTimersByTime(REST * 10);
    expect(list.port.shift()).toBe(100);

    list.touch("touchend");
    vi.advanceTimersByTime(REST);
    expect(list.raw()).toBe(1100);
  });

  it("notices the end of a touch whose row has left the list", () => {
    const list = setup();
    list.touch("touchstart");
    list.port.scrollTop += 100;
    list.row.remove();

    list.touch("touchend");
    vi.advanceTimersByTime(REST);

    expect(list.gestures.active()).toBe(false);
    expect(list.raw()).toBe(1100);
  });

  it("notices a drag that sends no touch events, as from inside an iframe", () => {
    const list = setup();
    list.move(990);

    expect(list.gestures.active()).toBe(true);
  });

  it("does not take the list's own writes for a gesture", () => {
    const list = setup();
    for (let i = 1; i < 10; i += 1) {
      list.port.scrollTop = 1000 + i * 20;
      vi.advanceTimersByTime(16);
      expect(list.gestures.active()).toBe(false);
    }

    expect(list.raw()).toBe(1180);
  });

  it("writes at once after a tap", () => {
    const list = setup();
    list.touch("touchstart");
    list.touch("touchend");

    list.port.scrollTop += 100;
    expect(list.raw()).toBe(1100);
  });

  it("starts from where the scroller bounces back to when pulled past an edge", () => {
    const list = setup();
    list.touch("touchstart");
    list.move(-60);
    expect(list.port.scrollTop).toBe(0);

    list.resize(8000);
    list.port.scrollTop = 3000;
    expect(list.port.shift()).toBe(3000);

    list.touch("touchend");
    list.move(0);
    vi.advanceTimersByTime(REST);
    expect(list.raw()).toBe(3000);
  });

  it("never shifts past the start or the end of the content", () => {
    const list = setup();
    list.touch("touchstart");

    list.port.scrollTop = -500;
    expect(list.port.scrollTop).toBe(0);

    list.port.scrollTop = 99_999;
    expect(list.port.scrollTop).toBeLessThanOrEqual(5000 - 400);
  });

  it("stops when the list goes away", () => {
    const list = setup();
    list.touch("touchstart");
    list.port.scrollTop += 100;
    list.onShift.mockClear();

    list.detach();
    vi.advanceTimersByTime(REST * 10);

    expect(list.onShift).not.toHaveBeenCalled();
    expect(list.gestures.active()).toBe(false);
  });
});
