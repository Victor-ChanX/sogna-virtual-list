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
} from "./helpers";

/**
 * Phone checks, run in the "mobile-chromium" (Pixel 7) and "mobile-webkit"
 * (iPhone 15) projects: a phone-sized viewport, touch input, and the high
 * pixel densities (2.625 and 3) at which row heights stop being whole
 * numbers of device pixels.
 *
 * What emulation cannot show: iOS momentum scrolling, rubber-band overscroll
 * at the edges, and the collapsing Safari toolbar. Those need a real device
 * or the iOS Simulator; see CONTRIBUTING.md.
 */

/** Scroll the list by `delta` pixels the way a finished fling leaves it. */
async function scrollBy(page: Page, delta: number) {
  await page.evaluate((by) => {
    const scroller = window.__e2e!.scrollerElement();
    scroller.scrollTop += by;
  }, delta);
  await settle(page);
}

test.describe("phone", () => {
  test("a tap that expands a table leaves the control under the finger", async ({ page }) => {
    await page.goto("/chat.html?kind=all");
    const toggle = page.locator("button[aria-expanded]");
    await toggle.scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    const before = (await toggle.boundingBox())!.y;

    await toggle.tap();
    await expect(toggle).toHaveText("Show fewer rows");
    await page.waitForTimeout(100);

    expect(Math.abs((await toggle.boundingBox())!.y - before)).toBeLessThanOrEqual(PX);
    // Nothing in a rich message may be wider than the phone.
    expect(
      await page.evaluate(() => {
        const scroller = window.__chat!.list.scrollerElement()!;

        return scroller.scrollWidth - scroller.clientWidth;
      }),
    ).toBe(0);
  });

  test("a tap inside an MCP App reaches the page, and wide content stays inside", async ({ page }) => {
    await page.addInitScript(() => {
      if (window !== window.top) return;
      window.__app = {
        html: `<button onclick="parent.postMessage({ jsonrpc: '2.0', id: 1, method: 'ui/message', params: { role: 'user', content: [{ type: 'text', text: 'Pick' }] } }, '*')">Pick</button><div style="width: 900px">Wide</div>`,
      };
    });
    await page.goto("/chat.html?kind=app");
    const content = page.frameLocator(".svl-app iframe").frameLocator("iframe");

    await content.getByRole("button").tap();
    await expect
      .poll(() => page.evaluate(() => window.__chat!.actions))
      .toMatchObject([{ type: "app", method: "ui/message", userActive: true }]);
    expect(
      await page.evaluate(() => {
        const scroller = window.__chat!.list.scrollerElement()!;

        return scroller.scrollWidth - scroller.clientWidth;
      }),
    ).toBe(0);
  });

  test("bottom-up opens flush on the latest message", async ({ page }) => {
    await open(page, { flow: "bottom-up", count: 200 });

    const snap = await snapshot(page);

    expect(Math.abs(snap.bottomGap)).toBeLessThanOrEqual(PX);
    expect(Math.abs(rowById(snap, "m199").bottom - snap.clientHeight)).toBeLessThanOrEqual(PX);
  });

  test("a streaming reply stays on the bottom edge", async ({ page }) => {
    await open(page, { flow: "bottom-up", count: 200 });
    await page.evaluate(() => window.__e2e!.streamStart());
    await nextFrame(page);

    let worst = 0;

    // Narrow screens wrap often, so most tokens here change the height.
    for (let token = 0; token < 60; token += 1) {
      await page.evaluate(() => window.__e2e!.streamTick(1));
      await nextFrame(page);

      const snap = await snapshot(page);
      worst = Math.max(worst, Math.abs(rowById(snap, "m200").bottom - snap.clientHeight));
    }

    expect(worst).toBeLessThanOrEqual(PX);
  });

  test("a reader who scrolled up is not moved by a streaming reply", async ({ page }) => {
    await open(page, { flow: "bottom-up", count: 200 });
    await scrollBy(page, -1200);

    const anchor = firstRowInView(await snapshot(page));

    await trackStart(page, anchor.id);
    await page.evaluate(() => window.__e2e!.streamStart());

    for (let token = 0; token < 30; token += 1) {
      await page.evaluate(() => window.__e2e!.streamTick(3));
      await nextFrame(page);
    }

    await settle(page);
    expectHeldStill(await trackStop(page));
  });

  test("prepending history keeps the reader's place", async ({ page }) => {
    await open(page, { flow: "bottom-up", count: 100 });
    await scrollBy(page, -900);

    const anchor = firstRowInView(await snapshot(page));

    await trackStart(page, anchor.id);
    await page.evaluate(() => window.__e2e!.prepend(50));
    await settle(page);
    expectHeldStill(await trackStop(page));
  });

  test("a tap stops a smooth scroll", async ({ page }) => {
    await open(page, { count: 2000 });
    await page.evaluate(() =>
      window.__e2e!.scrollToItem({ index: "LAST", align: "end", behavior: "smooth" }),
    );
    await page.waitForTimeout(60);
    await page.touchscreen.tap(120, 300);
    await page.waitForTimeout(900);
    await settle(page);

    const snap = await snapshot(page);
    expect(snap.bottomGap).toBeGreaterThan(1000);
    expect(await page.evaluate(() => window.__e2e!.counters.scrollDone)).toBe(0);
  });

  test("a real touch fling into history that loads mid-fling does not jump", async ({
    page,
    browserName,
  }) => {
    // Chromium exposes real touch scroll gestures (with momentum) through
    // the DevTools protocol; Playwright's WebKit does not.
    test.skip(browserName !== "chromium", "touch scroll gestures need Chromium's DevTools protocol");

    await open(page, { flow: "bottom-up", count: 40, autoload: 3 });

    // Sample, every frame, how far the reader's place moved since the last
    // frame. The user's fling moves it smoothly — tens of pixels a frame. A
    // missed anchor when a page of history lands would move it by the
    // height of that page, well over a thousand pixels, in one frame.
    await page.evaluate(() => {
      const scroller = window.__e2e!.scrollerElement();
      const top = scroller.getBoundingClientRect().top;
      const state = { worst: 0, frames: 0, id: "", last: 0, running: true };
      (window as unknown as { __fling: typeof state }).__fling = state;

      const tick = () => {
        if (!state.running) return;
        const row = state.id ? scroller.querySelector<HTMLElement>(`.row[data-id="${state.id}"]`) : null;

        if (row) {
          const now = row.getBoundingClientRect().top - top;
          state.worst = Math.max(state.worst, Math.abs(now - state.last));
          state.last = now;
          state.frames += 1;
        }

        // Re-pick a row near the middle when the tracked one leaves.
        if (!row || state.last < 0 || state.last > scroller.clientHeight - 40) {
          const rows = Array.from(scroller.querySelectorAll<HTMLElement>(".row"));
          const middle = rows.find((candidate) => candidate.getBoundingClientRect().top - top > scroller.clientHeight / 3);
          state.id = middle?.dataset.id ?? "";
          state.last = middle ? middle.getBoundingClientRect().top - top : 0;
        }

        requestAnimationFrame(tick);
      };

      requestAnimationFrame(tick);
    });

    const client = await page.context().newCDPSession(page);
    const fling = () =>
      client.send("Input.synthesizeScrollGesture", {
        x: 180,
        y: 300,
        // Positive yDistance scrolls toward the top.
        yDistance: 3000,
        speed: 4000,
        gestureSourceType: "touch",
      });
    const scrollTop = () => page.evaluate(() => window.__e2e!.scrollerElement().scrollTop);
    const loaded = () => page.evaluate(() => window.__e2e!.dataIds().length);

    // How far one fling travels depends on the platform (momentum differs
    // between macOS and Linux builds), so keep flinging until the list has
    // reached the top and loaded history twice, within a limit.
    const before = await scrollTop();
    await fling();
    await page.waitForTimeout(300);
    test.skip(
      (await scrollTop()) === before && (await loaded()) === 40,
      "this Chromium build does not scroll on synthesized touch gestures",
    );

    for (let attempt = 0; attempt < 10 && (await loaded()) < 80; attempt += 1) {
      await fling();
      await page.waitForTimeout(250);
    }
    await page.waitForTimeout(800);
    await settle(page);

    const result = await page.evaluate(() => {
      const state = (window as unknown as { __fling: { worst: number; frames: number; running: boolean } }).__fling;
      state.running = false;

      return {
        worst: state.worst,
        frames: state.frames,
        items: window.__e2e!.dataIds().length,
        startReached: window.__e2e!.counters.startReached,
      };
    });

    test.info().annotations.push({ type: "fling", description: JSON.stringify(result) });

    // History did load during the flings, once per visit to the top…
    expect(result.items).toBeGreaterThan(40);
    expect(result.startReached).toBeLessThanOrEqual(4);
    // …and no single frame moved the reader's place by more than a fling can.
    expect(result.frames).toBeGreaterThan(20);
    expect(result.worst).toBeLessThan(400);
  });
});
