import { expect, test, type Page } from "@playwright/test";

/** Mobile layout and touch interaction (runs in the "mobile" project: Pixel 7, touch enabled). */

const PAGES = ["", "/alphabet", "/alphabet/j-ksa", "/lessons", "/lessons/l10-vowel-signs", "/practice", "/flashcards", "/write/c-ka", "/progress", "/content"];

async function noHorizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}

test("bottom navigation is shown and the desktop navigation is hidden", async ({ page }) => {
  await page.goto("/en");
  await expect(page.getByTestId("bottom-nav")).toBeVisible();
  await expect(page.getByTestId("bottom-nav").getByRole("link")).toHaveCount(5);
  await expect(page.locator("header nav[aria-label='Main navigation']")).toBeHidden();
  await page.getByTestId("bottom-nav").getByRole("link", { name: /Alphabet/ }).tap();
  await expect(page).toHaveURL(/\/en\/alphabet$/);
  await expect(page.getByTestId("bottom-nav").getByRole("link", { name: /Alphabet/ })).toHaveAttribute("aria-current", "page");
});

for (const locale of ["en", "ru"]) {
  test(`no horizontal overflow on main pages (${locale})`, async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(`/${locale}${path}`);
      expect(await noHorizontalOverflow(page), `${locale}${path}`).toBe(true);
    }
  });
}

test("real touch input draws a stroke without scrolling the page", async ({ page }) => {
  await page.goto("/en/write/c-ka");
  const canvas = page.getByTestId("writing-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const scrollBefore = await page.evaluate(() => window.scrollY);
  // Raw touch events through the browser's input pipeline (Chrome DevTools Protocol).
  const client = await page.context().newCDPSession(page);
  const pt = (fx: number, fy: number) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy });
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(0.2, 0.2)] });
  for (let i = 1; i <= 8; i++) {
    await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(0.2, 0.2 + i * 0.07)] });
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(canvas).toHaveAttribute("data-strokes", "1");
  await expect(canvas).toHaveAttribute("data-last-pointer", "touch");
  expect(await canvas.evaluate((c) => getComputedStyle(c).touchAction)).toBe("none");
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
});

test("tapping the studio controls works on a phone", async ({ page }) => {
  await page.goto("/en/write/c-ka");
  const canvas = page.getByTestId("writing-canvas");
  await canvas.scrollIntoViewIfNeeded();
  // Draw with a synthetic touch pointer, then use real taps on the controls.
  await canvas.evaluate((c: HTMLCanvasElement) => {
    const r = c.getBoundingClientRect();
    const ev = (type: string, x: number, y: number) =>
      c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "touch", pointerId: 3, clientX: r.left + x, clientY: r.top + y }));
    ev("pointerdown", 30, 30);
    ev("pointermove", 120, 120);
    ev("pointerup", 120, 120);
  });
  await expect(canvas).toHaveAttribute("data-strokes", "1");
  await page.getByRole("button", { name: "Undo" }).tap();
  await expect(canvas).toHaveAttribute("data-strokes", "0");
  await page.getByRole("button", { name: "Redo" }).tap();
  await expect(canvas).toHaveAttribute("data-strokes", "1");
  await page.getByRole("button", { name: "I practised this letter" }).tap();
  await expect(page.getByTestId("practised-count")).toHaveText("Times practised: 1");
});

test("quiz options are large enough to tap", async ({ page }) => {
  await page.goto("/en/lessons/l01-simple-vowels");
  const option = page.getByTestId("quiz-option").first();
  const box = (await option.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  await option.tap();
  await expect(page.getByTestId("quiz-feedback")).toBeVisible();
});

test("varga table fits a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/en/alphabet");
  const grid = page.getByTestId("varga-grid");
  await grid.scrollIntoViewIfNeeded();
  const g = (await grid.boundingBox())!;
  expect(g.width).toBeLessThanOrEqual(360);
  expect(await noHorizontalOverflow(page)).toBe(true);
});
