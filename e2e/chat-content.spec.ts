/**
 * Rich messages in a real browser: what is on screen must stay put while
 * images load and parts expand, and what the reader entered must survive
 * virtualization. jsdom has no layout, so none of this shows up there.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

import { nextFrame, PX } from "./helpers";

// Type-only: brings in the `window.__chat` declaration.
import type {} from "./fixture/chat";

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="teal"/></svg>';

/** Open the page with images that load only when `loadImages` is called. */
async function open(page: Page, query: Record<string, string | number>) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/slow/*.svg", async (route) => {
    await released;
    await route.fulfill({ contentType: "image/svg+xml", body: SVG });
  });

  const search = new URLSearchParams(
    Object.entries(query).map(([key, value]) => [key, String(value)]),
  );
  await page.goto(`/chat.html?${search}`);
  await expect(page.locator(".row").first()).toBeVisible();
  await settle(page);

  return {
    loadImages: async () => {
      release();
      await page.waitForFunction(() => {
        const images = [...document.querySelectorAll("img")];

        return images.length > 0 && images.every((i) => i.complete && i.naturalWidth > 0);
      });
      await settle(page);
    },
  };
}

async function settle(page: Page) {
  for (let i = 0; i < 4; i += 1) await nextFrame(page);
}

const topOf = async (target: Locator) => (await target.boundingBox())!.y;
const atBottom = (page: Page) =>
  page.evaluate(() => window.__chat!.list.getScrollLocation().isAtBottom);
const scrollTo = async (page: Page, index: number, align: "start" | "end" = "start") => {
  await page.evaluate(
    (location) => window.__chat!.list.scrollToItem(location),
    { index, align },
  );
  await settle(page);
};

/**
 * Click a control and return how far it strayed from its place, over every
 * frame until things are quiet.
 */
async function clickAndMeasure(page: Page, target: Locator) {
  const element = await target.elementHandle();
  await page.evaluate((node) => {
    const start = node!.getBoundingClientRect().top;
    const state = { max: 0, stop: false };
    (window as unknown as { __stray: typeof state }).__stray = state;
    const sample = () => {
      if (node!.isConnected) {
        state.max = Math.max(state.max, Math.abs(node!.getBoundingClientRect().top - start));
      }
      if (!state.stop) requestAnimationFrame(sample);
    };
    sample();
  }, element);
  await target.click();
  await settle(page);

  return page.evaluate(() => {
    const state = (window as unknown as { __stray: { max: number; stop: boolean } }).__stray;
    state.stop = true;

    return state.max;
  });
}

for (const kind of ["image", "unsized", "images", "card"]) {
  test(`loading images moves nothing (${kind})`, async ({ page }) => {
    const { loadImages } = await open(page, { kind });
    const neighbour = page.locator('[data-id="m58"]');
    const before = await topOf(neighbour);

    await loadImages();

    expect(Math.abs((await topOf(neighbour)) - before)).toBeLessThanOrEqual(PX);
    expect(await atBottom(page)).toBe(true);
  });
}

for (const scroller of ["own", "window", "parent"]) {
  test(`the control stays in place when a table expands and collapses at the bottom (${scroller})`, async ({ page }) => {
    await open(page, { kind: "table", scroller });
    expect(await atBottom(page)).toBe(true);

    expect(await clickAndMeasure(page, page.getByRole("button", { name: "Copy table" }))).toBeLessThanOrEqual(PX);

    // The button sits below the rows, so the new rows push it down inside
    // its row: only scrolling by the same amount keeps it still.
    const toggle = page.locator("button[aria-expanded]");
    expect(await clickAndMeasure(page, toggle)).toBeLessThanOrEqual(PX);
    await expect(toggle).toHaveText("Show fewer rows");
    expect(await clickAndMeasure(page, toggle)).toBeLessThanOrEqual(PX);
    await expect(toggle).toHaveText("Show all 20 rows");
  });
}

test("the submit button stays in place when errors appear above it", async ({ page }) => {
  await open(page, { kind: "form", at: 50 });
  await scrollTo(page, 50);

  // The first wrong field gets the focus; it is on screen, so nothing scrolls.
  expect(await clickAndMeasure(page, page.getByRole("button", { name: "Submit" }))).toBeLessThanOrEqual(PX);
  await expect(page.getByText("Fill in this field")).toHaveCount(2);
  await expect(page.getByLabel("Guest")).toBeFocused();
});

test("a draft and an expanded table survive scrolling away", async ({ page }) => {
  await open(page, { kind: "all", at: 30 });
  await scrollTo(page, 30, "end");
  await page.getByLabel("Guest").fill("Lin");
  await page.getByLabel("Breakfast").check();
  await page.locator("button[aria-expanded]").click();

  await scrollTo(page, 0);
  await expect(page.locator("form")).toHaveCount(0);
  await scrollTo(page, 30, "end");

  await expect(page.getByLabel("Guest")).toHaveValue("Lin");
  await expect(page.getByLabel("Breakfast")).toBeChecked();
  await expect(page.locator("tbody tr")).toHaveCount(20);
});

test("a form submits once and keeps its height when it turns read-only", async ({ page }) => {
  await open(page, { kind: "form" });
  await page.getByLabel("Guest").fill("Lin");
  await page.getByLabel("Email").fill("lin@example.test");
  const row = page.locator('[data-id="m59"]');
  const height = (await row.boundingBox())!.height;

  await page.getByLabel("Email").press("Enter");
  await expect(page.getByText("✓ Submitted")).toBeVisible();

  expect(Math.abs((await row.boundingBox())!.height - height)).toBeLessThanOrEqual(PX);
  expect(await page.evaluate(() => window.__chat!.actions)).toEqual([
    {
      type: "elicitation",
      messageId: "m59",
      partId: "form",
      result: { action: "accept", content: { guest: "Lin", mail: "lin@example.test" } },
    },
  ]);
});

test("the image viewer survives streaming, pages with the arrow keys, and gives focus back", async ({ page }) => {
  const { loadImages } = await open(page, { kind: "images" });
  await loadImages();
  const tile = page.getByRole("button", { name: "Open photo 2 (2 of 3)" });
  await tile.focus();
  await page.keyboard.press("Enter");

  const viewer = page.getByRole("dialog");
  await expect(viewer).toContainText("2 / 3");
  await page.evaluate(() => window.__chat!.stream());
  await page.keyboard.press("ArrowRight");
  await expect(viewer).toContainText("3 / 3");
  // Paging replaces the focused link; the keys have to keep working.
  await viewer.getByRole("link", { name: "Download" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(viewer).toContainText("2 / 3");
  await page.keyboard.press("ArrowRight");
  await expect(viewer).toContainText("3 / 3");
  // The controls must really be on top of the page, not just in the DOM.
  await viewer.getByRole("button", { name: "Next image" }).click();
  await expect(viewer).toContainText("1 / 3");

  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  await expect(tile).toBeFocused();
  expect(await atBottom(page)).toBe(true);
});

test("a stream is still followed after a control was used at the bottom", async ({ page }) => {
  await open(page, { kind: "table" });
  await clickAndMeasure(page, page.getByRole("button", { name: "Copy table" }));
  for (let i = 0; i < 5; i += 1) {
    await page.evaluate(() => window.__chat!.stream());
    await nextFrame(page);
    expect(await atBottom(page)).toBe(true);
  }

  // Expanded, the reader is no longer at the bottom, and is left alone.
  const toggle = page.locator("button[aria-expanded]");
  await clickAndMeasure(page, toggle);
  await scrollTo(page, 59);
  const caption = page.locator("caption");
  const before = await topOf(caption);
  await page.evaluate(() => window.__chat!.stream());
  await settle(page);
  expect(Math.abs((await topOf(caption)) - before)).toBeLessThanOrEqual(PX);
});

test("a wide table scrolls inside its box, not the page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await open(page, { kind: "all" });
  const overflow = await page.evaluate(() => {
    const scroller = window.__chat!.list.scrollerElement()!;
    const box = document.querySelector(".svl-table-scroll")!;

    return { page: scroller.scrollWidth - scroller.clientWidth, table: box.scrollWidth - box.clientWidth };
  });

  expect(overflow.page).toBe(0);
  expect(overflow.table).toBeGreaterThan(0);
});
