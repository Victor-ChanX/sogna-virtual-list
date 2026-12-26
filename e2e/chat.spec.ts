import { expect, test, type Page } from "@playwright/test";

import {
  PX,
  expectHeldStill,
  firstRowInView,
  nextFrame,
  open,
  rowById,
  settle,
  snapshot,
  trackStart,
  trackStop,
  wheel,
  type Query,
} from "./helpers";

test.describe("virtualization", () => {
  test("renders only the rows near the viewport", async ({ page }) => {
    await open(page, { count: 2000 });

    const snap = await snapshot(page);

    expect(snap.rows.length).toBeGreaterThan(0);
    expect(snap.rows.length).toBeLessThan(60);
    // 2000 rows of at least one line each cannot fit in a short scroller.
    expect(snap.scrollHeight).toBeGreaterThan(2000 * 30);
  });
});

test.describe("initial position", () => {
  test("top-down starts at the first message", async ({ page }) => {
    await open(page, { count: 200 });

    const snap = await snapshot(page);

    expect(snap.scrollTop).toBe(0);
    expect(Math.abs(rowById(snap, "m0").top)).toBeLessThanOrEqual(PX);
  });

  for (const strict of [0, 1]) {
    test(`bottom-up opens on the latest message${strict ? " (StrictMode)" : ""}`, async ({
      page,
    }) => {
      await open(page, { flow: "bottom-up", count: 200, strict });

      const snap = await snapshot(page);
      const last = rowById(snap, "m199");

      expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
      expect(Math.abs(last.bottom - snap.clientHeight)).toBeLessThanOrEqual(PX);
    });
  }

  test("a short bottom-up conversation sits at the bottom edge", async ({
    page,
  }) => {
    await open(page, { flow: "bottom-up", count: 3 });

    const snap = await snapshot(page);

    expect(snap.rows.map((row) => row.id)).toEqual(["m0", "m1", "m2"]);
    expect(snap.scrollTop).toBe(0);
    expect(
      Math.abs(rowById(snap, "m2").bottom - snap.clientHeight),
    ).toBeLessThanOrEqual(PX);
    // …with empty space above the first message, not below the last.
    expect(rowById(snap, "m0").top).toBeGreaterThan(100);
  });

  test("bottom-up does not report the start as reached on mount", async ({
    page,
  }) => {
    await open(page, { flow: "bottom-up", count: 200 });

    const counters = await page.evaluate(() => window.__e2e!.counters);

    expect(counters.startReached).toBe(0);
    expect(counters.endReached).toBe(1);
  });
});

test.describe("streaming", () => {
  // `identity: "object"` leaves `itemIdentity` at its default — what a caller
  // gets by following the README's streaming example, where every token
  // replaces the streamed message with a new object.
  const variants: { name: string; query: Query }[] = [
    { name: "imperative", query: {} },
    { name: "controlled", query: { mode: "controlled" } },
    { name: "default itemIdentity", query: { identity: "object" } },
    {
      name: "controlled, default itemIdentity",
      query: { mode: "controlled", identity: "object" },
    },
  ];

  for (const variant of variants) {
    test(`keeps the growing message on the bottom edge (${variant.name})`, async ({
      page,
    }) => {
      await open(page, { flow: "bottom-up", count: 200, ...variant.query });
      await page.evaluate(() => window.__e2e!.streamStart());
      await nextFrame(page);

      let worstGap = 0;
      let worstEdge = 0;

      // One word per token: most tokens extend the current line, some wrap
      // onto a new one. Both must leave the message's bottom edge exactly on
      // the viewport's bottom edge.
      for (let token = 0; token < 80; token += 1) {
        await page.evaluate(() => window.__e2e!.streamTick(1));
        await nextFrame(page);

        const snap = await snapshot(page);
        const streamed = rowById(snap, "m200");

        worstGap = Math.max(worstGap, Math.abs(snap.bottomGap));
        worstEdge = Math.max(
          worstEdge,
          Math.abs(streamed.bottom - snap.clientHeight),
        );
      }

      expect(worstGap).toBeLessThanOrEqual(PX);
      expect(worstEdge).toBeLessThanOrEqual(PX);

      const location = await page.evaluate(() => window.__e2e!.location());
      expect(location.isAtBottom).toBe(true);
    });
  }

  test("does not move a reader who scrolled up", async ({ page }) => {
    await open(page, { flow: "bottom-up", count: 200 });
    await wheel(page, -1500);

    const before = await snapshot(page);
    const anchor = firstRowInView(before);

    await trackStart(page, anchor.id);
    await page.evaluate(() => window.__e2e!.streamStart());

    for (let token = 0; token < 30; token += 1) {
      await page.evaluate(() => window.__e2e!.streamTick(4));
      await nextFrame(page);
    }

    await settle(page);
    expectHeldStill(await trackStop(page));

    const after = await snapshot(page);
    expect(after.scrollTop).toBe(before.scrollTop);
    expect(after.scrollHeight).toBeGreaterThan(before.scrollHeight);
  });
});

test.describe("loading history", () => {
  for (const mode of ["imperative", "controlled"]) {
    test(`prepending keeps the viewport still mid-list (${mode})`, async ({
      page,
    }) => {
      await open(page, { flow: "bottom-up", count: 100, mode });
      await wheel(page, -800);

      const anchor = firstRowInView(await snapshot(page));

      await trackStart(page, anchor.id);
      await page.evaluate(() => window.__e2e!.prepend(50));
      await settle(page);
      expectHeldStill(await trackStop(page));

      const ids = await page.evaluate(() => window.__e2e!.dataIds());
      expect(ids).toHaveLength(150);
      expect(ids[0]).toBe("m-50");
    });
  }

  test("prepending at the very top keeps the first message in place", async ({
    page,
  }) => {
    await open(page, { flow: "bottom-up", count: 100 });
    await wheel(page, -100_000);

    const before = await snapshot(page);
    expect(before.scrollTop).toBe(0);
    expect(Math.abs(rowById(before, "m0").top)).toBeLessThanOrEqual(PX);

    await trackStart(page, "m0");
    await page.evaluate(() => window.__e2e!.prepend(50));
    await settle(page);
    expectHeldStill(await trackStop(page));

    const after = await snapshot(page);
    expect(after.scrollTop).toBeGreaterThan(500);
  });

  test("onStartReached loads one page per visit to the top", async ({
    page,
  }) => {
    await open(page, { flow: "bottom-up", count: 60, autoload: 5 });

    const counts = () =>
      page.evaluate(() => ({
        startReached: window.__e2e!.counters.startReached,
        items: window.__e2e!.dataIds().length,
      }));

    // Counted from a baseline taken after mount, so this test is only about
    // paging; what mount itself reports has its own test above.
    await page.waitForTimeout(300);
    await settle(page);
    const base = await counts();

    for (const visit of [1, 2]) {
      const expected = {
        startReached: base.startReached + visit,
        items: base.items + visit * 20,
      };

      await wheel(page, -100_000);
      await expect.poll(counts).toEqual(expected);
      await settle(page);

      // The loaded page pushed the viewport out of the top zone: it re-arms
      // the callback without refiring it, so there is no runaway loading…
      await page.waitForTimeout(400);
      expect(await counts()).toEqual(expected);
      // …and the reader is no longer sitting at the very top.
      expect((await snapshot(page)).scrollTop).toBeGreaterThan(100);
    }
  });
});

// An app in a message reloads when its row is created again, and a field in one
// loses the focus.
for (const mode of ["imperative", "controlled"]) {
  test(`changing the history above keeps the rows on screen as they are (${mode})`, async ({
    page,
  }) => {
    await open(page, { mode, flow: "bottom-up", count: 200 });
    await wheel(page, -1500);

    const survivors = await page.evaluate(async () => {
      const e2e = window.__e2e!;
      const rows = [...document.querySelectorAll<HTMLElement>(".row")];
      const out: string[] = [];

      for (const change of [() => e2e.prepend(30), () => e2e.removeFromStart(20)]) {
        change();
        await e2e.settle();
        out.push(`${rows.filter((row) => row.isConnected).length}/${rows.length}`);
      }

      return out;
    });

    const [all] = (survivors[0] as string).split("/").slice(1);
    expect(survivors).toEqual([`${all}/${all}`, `${all}/${all}`]);
  });
}

test.describe("trimming", () => {
  test("removing old messages from the start keeps the viewport still", async ({
    page,
  }) => {
    await open(page, { count: 300 });
    await page.evaluate(() =>
      window.__e2e!.scrollToItem({ index: 200, align: "start" }),
    );
    await settle(page);

    const anchor = firstRowInView(await snapshot(page));

    await trackStart(page, anchor.id);
    await page.evaluate(() => window.__e2e!.removeFromStart(50));
    await settle(page);
    expectHeldStill(await trackStop(page));

    const ids = await page.evaluate(() => window.__e2e!.dataIds());
    expect(ids).toHaveLength(250);
    expect(ids[0]).toBe("m50");
  });
});

test.describe("scrollToItem", () => {
  test("jumps to an item that was never measured", async ({ page }) => {
    await open(page, { count: 500 });
    await page.evaluate(() =>
      window.__e2e!.scrollToItem({ index: 250, align: "start" }),
    );
    await settle(page);

    const snap = await snapshot(page);
    expect(Math.abs(rowById(snap, "m250").top)).toBeLessThanOrEqual(PX);
  });

  test("smooth-scrolls to the real bottom and reports completion", async ({
    page,
  }) => {
    await open(page, { count: 500 });
    await page.evaluate(() =>
      window.__e2e!.scrollToItem({
        index: "LAST",
        align: "end",
        behavior: "smooth",
      }),
    );

    await expect
      .poll(() => page.evaluate(() => window.__e2e!.counters.scrollDone))
      .toBe(1);
    await settle(page);

    const snap = await snapshot(page);
    expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
    expect(
      Math.abs(rowById(snap, "m499").bottom - snap.clientHeight),
    ).toBeLessThanOrEqual(PX);
    expect(await page.evaluate(() => window.__e2e!.counters.scrollDone)).toBe(1);
  });

  test("a wheel gesture interrupts a smooth scroll", async ({ page }) => {
    await open(page, { count: 2000 });
    await page.mouse.move(400, 300);
    await page.evaluate(() =>
      window.__e2e!.scrollToItem({
        index: "LAST",
        align: "end",
        behavior: "smooth",
      }),
    );
    await page.mouse.wheel(0, -40);
    await page.waitForTimeout(900);
    // The user keeps scrolling after taking over. This also forces a commit
    // in engines where the first wheel tick moved nothing.
    await wheel(page, -40);

    const snap = await snapshot(page);
    // Interrupted: far from the bottom, and `done` never fired.
    expect(snap.bottomGap).toBeGreaterThan(1000);
    expect(await page.evaluate(() => window.__e2e!.counters.scrollDone)).toBe(0);
  });
});

test.describe("scrolling up through history that was never measured", () => {
  // Rows above the viewport still have estimated heights. As they come into
  // range and get their real height, the visible content must keep moving by
  // exactly the distance the wheel asked for — no extra jumps.
  for (const overscan of [0, 400]) {
    test(`content follows the wheel exactly (increaseViewportBy=${overscan})`, async ({
      page,
    }) => {
      await open(page, { flow: "bottom-up", count: 400, overscan });

      const STEP = 120;

      // Calibrate what one wheel step moves in this engine, over rows that
      // are already measured: up one step, back down, then up again.
      await wheel(page, -STEP);
      await wheel(page, STEP);

      let previous = await snapshot(page);
      let anchor = firstRowInView(previous);
      await wheel(page, -STEP);
      let current = await snapshot(page);
      const distance = rowById(current, anchor.id).top - anchor.top;

      expect(distance).toBeGreaterThan(STEP / 2);

      let worst = 0;

      for (let step = 0; step < 25; step += 1) {
        previous = current;
        // Re-pick each step so the watched row is always on screen.
        anchor = firstRowInView(previous);

        await wheel(page, -STEP);
        current = await snapshot(page);

        const moved = rowById(current, anchor.id).top - anchor.top;
        worst = Math.max(worst, Math.abs(moved - distance));
      }

      expect(worst).toBeLessThanOrEqual(PX);
    });
  }
});

test.describe("padding on the list's own scroller", () => {
  const PAD = 24;

  test("a bottom-up list opens with its last message on the padding edge", async ({ page }) => {
    await open(page, { flow: "bottom-up", count: 200, pad: PAD });

    const snap = await snapshot(page);

    expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
    expect(Math.abs(rowById(snap, "m199").bottom - (snap.clientHeight - PAD))).toBeLessThanOrEqual(PX);
  });

  test("a short conversation sits on the padding, and a stream follows it", async ({ page }) => {
    await open(page, { flow: "bottom-up", count: 3, pad: PAD });

    let snap = await snapshot(page);
    expect(snap.scrollTop).toBe(0);
    expect(Math.abs(rowById(snap, "m2").bottom - (snap.clientHeight - PAD))).toBeLessThanOrEqual(PX);

    await page.evaluate(() => window.__e2e!.streamStart());
    let worst = 0;

    // Grows from a short conversation into one that scrolls.
    for (let token = 0; token < 120; token += 1) {
      await page.evaluate(() => window.__e2e!.streamTick(2));
      await nextFrame(page);

      snap = await snapshot(page);
      worst = Math.max(worst, Math.abs(rowById(snap, "m3").bottom - (snap.clientHeight - PAD)));
    }

    expect(worst).toBeLessThanOrEqual(PX);
  });
});

test.describe("window resize", () => {
  test("stays pinned to the bottom when rows re-wrap", async ({ page }) => {
    await open(page, { flow: "bottom-up", count: 200 });

    for (const width of [420, 800, 560]) {
      await page.setViewportSize({ width, height: 700 });
      await settle(page);

      const snap = await snapshot(page);

      expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
      expect(
        Math.abs(rowById(snap, "m199").bottom - snap.clientHeight),
      ).toBeLessThanOrEqual(PX);
    }
  });
});

// An on-screen keyboard, a phone turned on its side, a composer that grows with
// its text, or a typing indicator: the room for the messages changes while the
// messages stay the same.
test.describe("the space around the messages changes", () => {
  const resize = async (page: Page, scroller: string, height: number) => {
    if (scroller === "window") await page.setViewportSize({ width: 800, height });
    else {
      await page.evaluate(
        ([selector, px]) => {
          document.querySelector<HTMLElement>(selector as string)!.style.height = `${px}px`;
        },
        [scroller === "own" ? "#frame" : "#parent", height] as const,
      );
    }
    await settle(page);
  };

  for (const scroller of ["own", "window", "parent"]) {
    test(`a list at the bottom stays there (scroller: ${scroller})`, async ({ page }) => {
      await open(page, { scroller, flow: "bottom-up", count: 200 });

      for (const height of [600, 300, 420, 200, 600]) {
        await resize(page, scroller, height);

        const snap = await snapshot(page);
        expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
        expect(Math.abs(rowById(snap, "m199").bottom - snap.clientHeight)).toBeLessThanOrEqual(PX);
      }
    });

    test(`a reader further up is not moved (scroller: ${scroller})`, async ({ page }) => {
      await open(page, { scroller, flow: "bottom-up", count: 200 });
      await wheel(page, -1500);
      await trackStart(page, firstRowInView(await snapshot(page)).id);

      for (const height of [300, 600]) await resize(page, scroller, height);

      expectHeldStill(await trackStop(page));
    });
  }

  for (const footer of ["end", "sticky"]) {
    test(`a growing footer does not cover the last message (${footer})`, async ({ page }) => {
      await open(page, { footer, flow: "bottom-up", count: 200 });

      for (const height of [120, 200, 40]) {
        await page.evaluate((px) => {
          document.getElementById("footer")!.style.height = `${px}px`;
        }, height);
        await settle(page);

        const snap = await snapshot(page);
        expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
        expect(
          Math.abs(rowById(snap, "m199").bottom - (snap.clientHeight - height)),
        ).toBeLessThanOrEqual(PX);
      }
    });
  }

  test("a list at the bottom stays there when a phone is turned", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 660 });
    await open(page, { scroller: "window", flow: "bottom-up", count: 200 });

    for (const [width, height] of [[850, 310], [390, 660], [850, 310], [390, 660]] as const) {
      await page.setViewportSize({ width, height });
      await settle(page);

      const snap = await snapshot(page);
      expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
      expect(Math.abs(rowById(snap, "m199").bottom - snap.clientHeight)).toBeLessThanOrEqual(PX);
    }
  });

  test("a list at the bottom stays there when the scroll event comes first", async ({ page }) => {
    await open(page, { flow: "bottom-up", count: 200 });
    await resize(page, "own", 300);

    // Turning a phone back upright: more height, less width. The scroller is
    // moved back from its end, and iOS reports that before the new size.
    await page.evaluate(() => {
      const frame = document.getElementById("frame")!;
      const element = window.__e2e!.scrollerElement();
      frame.style.height = "600px";
      frame.style.width = "380px";
      void element.scrollTop;
      element.dispatchEvent(new Event("scroll"));
    });
    await settle(page);

    const snap = await snapshot(page);
    expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
    expect(Math.abs(rowById(snap, "m199").bottom - snap.clientHeight)).toBeLessThanOrEqual(PX);
  });

  test("a top-down list that no longer fits keeps showing its start", async ({ page }) => {
    await open(page, { count: 4 });
    await resize(page, "own", 100);

    expect((await snapshot(page)).scrollTop).toBe(0);
  });
});

// iOS puts the position of the gesture back in every frame, whatever a page
// writes to `scrollTop` meanwhile. No desktop browser does that, so these tests
// do it themselves and tell the list that it runs on iOS.
for (const scroller of ["own", "window", "parent"]) {
  test(`iOS: a drag is not disturbed by history loading above (scroller: ${scroller})`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const supports = CSS.supports.bind(CSS) as (...args: string[]) => boolean;
      CSS.supports = (...args: string[]) =>
        args[0] === "-webkit-touch-callout" || supports(...args);
    });
    await open(page, { scroller, flow: "bottom-up", count: 200 });
    await wheel(page, -900);

    const result = await page.evaluate(async () => {
      const e2e = window.__e2e!;
      const element = e2e.scrollerElement();
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      // The first row in view: it moves down with the finger and stays in view.
      const row = [...document.querySelectorAll<HTMLElement>(".row")].find(
        (candidate) => candidate.getBoundingClientRect().top >= e2e.viewportTop(),
      )!;
      const selector = `.row[data-id="${row.dataset.id}"]`;
      const rowTop = () => document.querySelector(selector)?.getBoundingClientRect().top ?? NaN;
      const start = { row: rowTop(), scroller: element.scrollTop };
      const SPEED = 8;
      const off: number[] = [];

      row.dispatchEvent(new Event("touchstart", { bubbles: true }));
      for (let i = 1; i <= 50; i += 1) {
        element.scrollTop = start.scroller - i * SPEED;
        if (i === 15) e2e.prepend(30);
        await frame();
        off.push(Math.abs(rowTop() - (start.row + i * SPEED)));
      }
      const dragged = element.scrollTop;
      // iOS sends this to the element that was touched, even if the list has
      // replaced it in the meantime.
      row.dispatchEvent(new Event("touchend", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 400));

      return {
        worst: off.some(Number.isNaN) ? "row lost" : Math.max(...off),
        rowMovedAtRest: Math.abs(rowTop() - (start.row + 50 * SPEED)),
        scrollerMovedAtRest: element.scrollTop - dragged,
        shiftLeft: document.querySelector<HTMLElement>(
          '[data-testid="sogna-virtual-list-list"]',
        )!.style.top,
      };
    });

    expect(result.worst).toBeLessThanOrEqual(PX);
    expect(result.rowMovedAtRest).toBeLessThanOrEqual(PX);
    // Now the loaded messages are part of the scroll position.
    expect(result.scrollerMovedAtRest).toBeGreaterThan(30 * 30);
    expect(result.shiftLeft).toBe("");
  });
}

// The same guarantees have to hold when something else does the scrolling:
// the window, or an ancestor element, each with a banner above the list.
for (const scroller of ["window", "parent"]) {
  test.describe(`external scroller: ${scroller}`, () => {
    const BANNER = 180;

    test("virtualizes below the content that precedes the list", async ({
      page,
    }) => {
      await open(page, { scroller, count: 1000 });

      const snap = await snapshot(page);

      expect(snap.scrollTop).toBe(0);
      expect(snap.rows.length).toBeGreaterThan(0);
      expect(snap.rows.length).toBeLessThan(60);
      // The first message starts right under the banner…
      expect(Math.abs(rowById(snap, "m0").top - BANNER)).toBeLessThanOrEqual(PX);
      // …and the scroller is as tall as the banner plus the whole list.
      expect(snap.scrollHeight).toBeGreaterThan(1000 * 30);
    });

    test("renders the right rows after scrolling far down", async ({ page }) => {
      await open(page, { scroller, count: 1000 });
      await wheel(page, 20_000);

      const snap = await snapshot(page);

      expect(snap.scrollTop).toBe(20_000);
      // The viewport is covered: a row starts at or above its top edge and
      // one ends at or below its bottom edge, with no gaps in between.
      expect(snap.rows[0]!.top).toBeLessThanOrEqual(0);
      expect(snap.rows.at(-1)!.bottom).toBeGreaterThanOrEqual(snap.clientHeight);
      for (let index = 1; index < snap.rows.length; index += 1) {
        expect(
          Math.abs(snap.rows[index]!.top - snap.rows[index - 1]!.bottom),
        ).toBeLessThanOrEqual(PX);
      }
    });

    test("scrollToItem lands an item on the viewport's top edge", async ({
      page,
    }) => {
      await open(page, { scroller, count: 500 });
      await page.evaluate(() =>
        window.__e2e!.scrollToItem({ index: 250, align: "start" }),
      );
      await settle(page);

      const snap = await snapshot(page);
      expect(Math.abs(rowById(snap, "m250").top)).toBeLessThanOrEqual(PX);
    });

    test("bottom-up opens on the latest message and follows a stream", async ({
      page,
    }) => {
      await open(page, { scroller, flow: "bottom-up", count: 200 });

      let snap = await snapshot(page);
      expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
      expect(
        Math.abs(rowById(snap, "m199").bottom - snap.clientHeight),
      ).toBeLessThanOrEqual(PX);

      await page.evaluate(() => window.__e2e!.streamStart());
      await nextFrame(page);

      let worstEdge = 0;

      for (let token = 0; token < 60; token += 1) {
        await page.evaluate(() => window.__e2e!.streamTick(1));
        await nextFrame(page);

        snap = await snapshot(page);
        worstEdge = Math.max(
          worstEdge,
          Math.abs(rowById(snap, "m200").bottom - snap.clientHeight),
        );
      }

      expect(worstEdge).toBeLessThanOrEqual(PX);
    });

    test("prepending keeps the viewport still", async ({ page }) => {
      await open(page, { scroller, flow: "bottom-up", count: 100 });
      await wheel(page, -800);

      const anchor = firstRowInView(await snapshot(page));

      await trackStart(page, anchor.id);
      await page.evaluate(() => window.__e2e!.prepend(50));
      await settle(page);
      expectHeldStill(await trackStop(page));
    });

    test("content follows the wheel through unmeasured history", async ({
      page,
    }) => {
      await open(page, { scroller, flow: "bottom-up", count: 400 });

      const STEP = 120;

      await wheel(page, -STEP);
      await wheel(page, STEP);

      let previous = await snapshot(page);
      let anchor = firstRowInView(previous);
      await wheel(page, -STEP);
      let current = await snapshot(page);
      const distance = rowById(current, anchor.id).top - anchor.top;

      expect(distance).toBeGreaterThan(STEP / 2);

      let worst = 0;

      for (let step = 0; step < 20; step += 1) {
        previous = current;
        anchor = firstRowInView(previous);

        await wheel(page, -STEP);
        current = await snapshot(page);

        const moved = rowById(current, anchor.id).top - anchor.top;
        worst = Math.max(worst, Math.abs(moved - distance));
      }

      expect(worst).toBeLessThanOrEqual(PX);
    });

    test("smooth-scrolls to the real bottom and reports completion", async ({
      page,
    }) => {
      await open(page, { scroller, count: 500 });
      await page.evaluate(() =>
        window.__e2e!.scrollToItem({
          index: "LAST",
          align: "end",
          behavior: "smooth",
        }),
      );

      await expect
        .poll(() => page.evaluate(() => window.__e2e!.counters.scrollDone))
        .toBe(1);
      await settle(page);

      const snap = await snapshot(page);
      expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
      expect(
        Math.abs(rowById(snap, "m499").bottom - snap.clientHeight),
      ).toBeLessThanOrEqual(PX);
    });
  });
}

interface GroupState {
  /** Row wrappers in list order, each with the group header it contains. */
  rows: { id: string; top: number; bottom: number; inlineGroup: string | null }[];
  /** Inline headers in list order. */
  inline: { group: string; top: number; bottom: number }[];
  /** Headers pinned to the top of the viewport (at most one is expected). */
  pinned: { group: string; top: number; bottom: number }[];
}

const groupState = (page: Page): Promise<GroupState> =>
  page.evaluate(() => {
    const origin = window.__e2e!.viewportTop();
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect();

      return { top: rect.top - origin, bottom: rect.bottom - origin };
    };
    const headers = (sticky: "0" | "1") =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          `.group-header[data-sticky="${sticky}"]`,
        ),
      ).map((header) => ({ group: header.dataset.group!, ...box(header) }));

    return {
      rows: Array.from(
        document.querySelectorAll<HTMLElement>("[data-index]"),
      ).map((wrapper) => ({
        id: wrapper.querySelector<HTMLElement>(".row")!.dataset.id!,
        inlineGroup:
          wrapper.querySelector<HTMLElement>(".group-header")?.dataset.group ??
          null,
        ...box(wrapper),
      })),
      inline: headers("0"),
      pinned: headers("1"),
    };
  });

for (const scroller of ["own", "window"]) {
  test.describe(`group headers (scroller: ${scroller})`, () => {
    const GROUP = 4;
    // In the window mode a banner sits above the list.
    const LEAD = scroller === "window" ? 180 : 0;
    const groupOf = (id: string) => String(Math.floor(Number(id.slice(1)) / GROUP));

    test("an inline header sits above the first item of each group", async ({
      page,
    }) => {
      await open(page, { scroller, count: 200, groups: GROUP });

      const state = await groupState(page);

      expect(state.rows.length).toBeGreaterThan(GROUP);
      for (const row of state.rows) {
        const first = Number(row.id.slice(1)) % GROUP === 0;

        expect(row.inlineGroup).toBe(first ? groupOf(row.id) : null);
      }

      // The header is part of its row, so rows still tile without gaps.
      expect(Math.abs(state.rows[0]!.top - LEAD)).toBeLessThanOrEqual(PX);
      for (let index = 1; index < state.rows.length; index += 1) {
        expect(
          Math.abs(state.rows[index]!.top - state.rows[index - 1]!.bottom),
        ).toBeLessThanOrEqual(PX);
      }

      // At the very top the first group's own header is on screen: nothing
      // is pinned over it.
      expect(state.pinned).toHaveLength(0);
    });

    test("the pinned header names the current group and is pushed out by the next", async ({
      page,
    }) => {
      await open(page, { scroller, count: 200, groups: GROUP });

      let pinnedSeen = 0;
      let pushedSeen = 0;

      // Small, odd steps so the viewport's top edge lands in every kind of
      // place: mid-group, just before a header, on a header, just after one.
      for (let step = 0; step < 70; step += 1) {
        await wheel(page, 53);

        const state = await groupState(page);
        const current = state.rows.find(
          (row) => row.top <= 0.5 && row.bottom > 0.5,
        );

        expect(state.pinned.length).toBeLessThanOrEqual(1);
        if (!current) {
          // The list has not reached the top of the viewport yet.
          expect(state.pinned).toHaveLength(0);
          continue;
        }

        const pinned = state.pinned[0];
        const ownHeaderOnScreen =
          current.inlineGroup !== null && current.top >= -0.5;

        if (ownHeaderOnScreen) {
          expect(pinned).toBeUndefined();
          continue;
        }

        expect(pinned).toBeDefined();
        expect(pinned!.group).toBe(groupOf(current.id));
        pinnedSeen += 1;

        // Never below the top edge, and never over the next group's header.
        expect(pinned!.top).toBeLessThanOrEqual(PX);

        const height = pinned!.bottom - pinned!.top;
        const next = state.inline.find((header) => header.top > 0.5);

        if (next && next.top < height) {
          expect(Math.abs(pinned!.bottom - next.top)).toBeLessThanOrEqual(PX);
          pushedSeen += 1;
        } else {
          expect(Math.abs(pinned!.top)).toBeLessThanOrEqual(PX);
        }
      }

      // The walk must actually have exercised both states.
      expect(pinnedSeen).toBeGreaterThan(30);
      expect(pushedSeen).toBeGreaterThan(0);
    });
  });
}
