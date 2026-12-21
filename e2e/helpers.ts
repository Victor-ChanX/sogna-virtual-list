/** Helpers shared by the desktop (chat.spec.ts) and phone (mobile.spec.ts) suites. */
import { expect, type Page } from "@playwright/test";

// Type-only: brings in the `window.__e2e` declaration and the driver's types.
import type { FrameStats } from "./fixture/main";

/**
 * Positions are compared in CSS pixels. Row heights are fractional (text
 * layout) while `scrollTop` is an integer in some engines, so "the same
 * place" means "within a pixel and a half".
 */
export const PX = 1.5;

export type Query = Record<string, string | number>;

export interface Snapshot {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  /** Distance from the current position to the very bottom. */
  bottomGap: number;
  /** Rendered rows in list order, positioned relative to the scroller. */
  rows: { id: string; top: number; bottom: number }[];
}

export async function open(page: Page, query: Query = {}) {
  const search = new URLSearchParams(
    Object.entries(query).map(([key, value]) => [key, String(value)]),
  );

  await page.goto(`/?${search.toString()}`);
  await page.waitForFunction(() => window.__e2e !== undefined);
  await settle(page);
}

export const settle = (page: Page) => page.evaluate(() => window.__e2e!.settle());

/** Let the browser run a full frame (layout, observers, paint) or two. */
export const nextFrame = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

export const snapshot = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => {
    // The fixture knows what scrolls: the list itself, an ancestor, or the
    // window.
    const scroller = window.__e2e!.scrollerElement();
    const origin = window.__e2e!.viewportTop();

    return {
      scrollTop: scroller.scrollTop,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight,
      bottomGap:
        scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop,
      rows: Array.from(document.querySelectorAll<HTMLElement>(".row")).map(
        (row) => {
          const rect = row.getBoundingClientRect();

          return {
            id: row.dataset.id!,
            top: rect.top - origin,
            bottom: rect.bottom - origin,
          };
        },
      ),
    };
  });

/** The first row that starts inside the viewport — a stable thing to watch. */
export function firstRowInView(snap: Snapshot) {
  const row = snap.rows.find((candidate) => candidate.top >= 0);
  if (!row) throw new Error("no row starts inside the viewport");

  return row;
}

export function rowById(snap: Snapshot, id: string) {
  const row = snap.rows.find((candidate) => candidate.id === id);
  if (!row) throw new Error(`row ${id} is not rendered`);

  return row;
}

/** Scroll with real wheel input over the list, then wait for it to land. */
export async function wheel(page: Page, deltaY: number) {
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, deltaY);
  await settle(page);
}

export const trackStart = (page: Page, id: string) =>
  page.evaluate((rowId) => window.__e2e!.trackStart(rowId), id);

export const trackStop = (page: Page): Promise<FrameStats> =>
  page.evaluate(() => window.__e2e!.trackStop());

/**
 * A tracked row "held still" when it was in the DOM on every sampled frame
 * and its on-screen position never left a `PX`-wide band — i.e. there was no
 * frame, not even a single one, where the content jumped.
 */
export function expectHeldStill(stats: FrameStats) {
  expect(stats.samples).toBeGreaterThan(3);
  expect(stats.missing).toBe(0);
  expect(stats.max - stats.min).toBeLessThanOrEqual(PX);
}

