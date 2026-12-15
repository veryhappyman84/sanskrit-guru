import { expect, test, type Page } from "@playwright/test";
import { generateQuiz, seedFor } from "../src/modules/devanagari/exercises";
import { getLesson } from "../src/modules/devanagari/lessons";

/**
 * A01-003: Safari engine coverage. Runs in the "webkit" project (Playwright WebKit with
 * the iPhone 13 device profile: 390×664 viewport, touch, mobile user agent).
 * This is the WebKit engine in an emulated iPhone profile — NOT a physical iPhone.
 * Chromium-only tools (CDP) are not used here; touch drawing uses synthetic pointer events.
 */

type Violation = { directive: string; disposition: string; blocked: string };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: Violation[] };
    w.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      w.__csp.push({ directive: e.effectiveDirective, disposition: e.disposition, blocked: e.blockedURI });
    });
  });
});

async function enforcedViolations(page: Page) {
  const all = await page.evaluate(() => (window as unknown as { __csp: Violation[] }).__csp);
  return all.filter((v) => v.disposition === "enforce");
}

async function noHorizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}

test("runs on the WebKit engine with a phone profile", async ({ page, browserName }) => {
  expect(browserName).toBe("webkit");
  await page.goto("/en");
  const ua = await page.evaluate(() => navigator.userAgent);
  expect(ua).toMatch(/iPhone/);
  expect(page.viewportSize()!.width).toBeLessThan(500);
});

test("navigation: bottom navigation works with taps", async ({ page }) => {
  await page.goto("/en");
  const nav = page.getByTestId("bottom-nav");
  await expect(nav).toBeVisible();
  await expect(page.locator("header nav[aria-label='Main navigation']")).toBeHidden();
  for (const [name, url] of [
    [/Alphabet/, /\/en\/alphabet$/],
    [/Lessons/, /\/en\/lessons$/],
    [/Progress/, /\/en\/progress$/],
  ] as const) {
    await nav.getByRole("link", { name }).tap();
    await expect(page).toHaveURL(url);
    await expect(nav.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
  }
});

test("alphabet explorer: varga table, tile and symbol page", async ({ page }) => {
  await page.goto("/en/alphabet");
  await expect(page.getByTestId("varga-grid")).toBeVisible();
  await page.getByTestId("tile-c-ka").filter({ visible: true }).first().tap();
  await expect(page).toHaveURL(/\/en\/alphabet\/c-ka$/);
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toContainText("क");
});

test("script switching changes Sanskrit text and is remembered", async ({ page }) => {
  await page.goto("/en/alphabet");
  const first = page.getByTestId("tile-c-ka").locator("[data-script]").first();
  await expect(first).toHaveAttribute("data-script", "devanagari");
  await page.getByTestId("script-switch").getByRole("button", { name: "IAST" }).tap();
  await expect(first).toHaveAttribute("data-script", "iast");
  await expect(first).toHaveText("ka");
  await page.reload();
  await expect(page.getByTestId("tile-c-ka").locator("[data-script]").first()).toHaveAttribute("data-script", "iast");
});

test("quiz completion with taps, and local progress persists after reload", async ({ page }) => {
  const lessonId = "l01-simple-vowels";
  const lesson = getLesson(lessonId)!;
  const quiz = generateQuiz({ symbolIds: lesson.symbolIds, type: "mixed", count: 10, seed: seedFor(`lesson:${lessonId}`, 0) });
  await page.goto(`/en/lessons/${lessonId}`);
  for (const q of quiz) {
    await expect(page.getByTestId("quiz")).toHaveAttribute("data-question-id", q.id);
    await page.locator(`[data-testid="quiz-option"][data-option-id="${q.correctOptionId}"]`).tap();
    await expect(page.getByTestId("quiz-feedback")).toHaveAttribute("data-correct", "true");
    await page.getByTestId("quiz-next").tap();
  }
  await expect(page.getByTestId("quiz-result")).toHaveAttribute("data-score", "100");
  await page.reload();
  await page.goto("/en/progress");
  await expect(page.getByTestId("stat-lessons")).toHaveText(/^1\s*\//);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("sanskrit-guru.progress")!));
  expect(stored.completedLessons).toEqual([lessonId]);
});

test("learned mark persists across reloads", async ({ page }) => {
  await page.goto("/en/alphabet/v-a");
  await page.getByTestId("learned-toggle").tap();
  await expect(page.getByTestId("learned-toggle")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByTestId("learned-toggle")).toHaveAttribute("aria-pressed", "true");
});

test("Writing Studio: touch-pointer drawing, undo, redo and clear", async ({ page }) => {
  await page.goto("/en/write/c-ka");
  const canvas = page.getByTestId("writing-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const draw = () =>
    canvas.evaluate((c: HTMLCanvasElement) => {
      const r = c.getBoundingClientRect();
      const ev = (type: string, x: number, y: number) =>
        c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "touch", pointerId: 7, isPrimary: true, clientX: r.left + x, clientY: r.top + y }));
      ev("pointerdown", 30, 30);
      for (let i = 1; i <= 10; i++) ev("pointermove", 30 + i * 10, 30 + i * 10);
      ev("pointerup", 130, 130);
    });
  await draw();
  await expect(canvas).toHaveAttribute("data-strokes", "1");
  await expect(canvas).toHaveAttribute("data-last-pointer", "touch");
  expect(await canvas.evaluate((c) => getComputedStyle(c).touchAction)).toBe("none");
  const inked = await canvas.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
    return n;
  });
  expect(inked).toBeGreaterThan(50);
  await page.getByRole("button", { name: "Undo" }).tap();
  await expect(canvas).toHaveAttribute("data-strokes", "0");
  await page.getByRole("button", { name: "Redo" }).tap();
  await expect(canvas).toHaveAttribute("data-strokes", "1");
  await draw();
  await expect(canvas).toHaveAttribute("data-strokes", "2");
  await page.getByRole("button", { name: "Clear" }).tap();
  await expect(canvas).toHaveAttribute("data-strokes", "0");
});

for (const locale of ["en", "ru"]) {
  test(`responsive layout: no horizontal overflow (${locale})`, async ({ page }) => {
    for (const path of ["", "/alphabet", "/alphabet/j-ksa", "/lessons", "/lessons/l10-vowel-signs", "/practice", "/flashcards", "/write/c-ka", "/progress", "/content"]) {
      await page.goto(`/${locale}${path}`);
      expect(await noHorizontalOverflow(page), `${locale}${path}`).toBe(true);
    }
  });
}

test("font rendering: self-hosted Noto fonts load in WebKit with no third-party requests", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).hostname !== "127.0.0.1") external.push(r.url());
  });
  await page.goto("/en/alphabet/j-ksa");
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    await document.fonts.load('400 32px "Noto Sans Devanagari"', "क्ष");
    await document.fonts.load('400 16px "Noto Sans"', "ṛṃḥ");
    return {
      deva: document.fonts.check('400 32px "Noto Sans Devanagari"', "क्ष"),
      iast: document.fonts.check('400 16px "Noto Sans"', "ṛṃḥṅ"),
      loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")),
    };
  });
  expect(fonts.deva).toBe(true);
  expect(fonts.iast).toBe(true);
  expect(fonts.loaded).toContain("Noto Sans Devanagari");
  // The conjunct is shaped as one cluster (narrower than क + ् + ष drawn separately).
  const widths = await page.evaluate(() => {
    const c = document.createElement("canvas").getContext("2d")!;
    c.font = '400 64px "Noto Sans Devanagari"';
    return { cluster: c.measureText("क्ष").width, parts: c.measureText("क").width + c.measureText("्").width + c.measureText("ष").width };
  });
  expect(widths.cluster).toBeGreaterThan(0);
  expect(widths.cluster).toBeLessThan(widths.parts);
  expect(external).toEqual([]);
});

for (const path of ["/en/alphabet", "/ru/lessons/l01-simple-vowels", "/en/write/c-ka", "/en/progress"]) {
  test(`no enforced CSP violations in WebKit (${path})`, async ({ page }) => {
    await page.goto(path);
    await page.getByTestId("script-switch").getByRole("button", { name: "IAST" }).tap();
    await expect(page.getByTestId("script-switch").getByRole("button", { name: "IAST" })).toHaveAttribute("aria-pressed", "true");
    expect(await enforcedViolations(page)).toEqual([]);
  });
}

test("progress import works in WebKit with preview and confirmation, without network", async ({ page }) => {
  const external: string[] = [];
  await page.goto("/en/progress");
  page.on("request", (r) => {
    if (new URL(r.url()).hostname !== "127.0.0.1") external.push(r.url());
  });
  const file = {
    format: "sanskrit-guru-progress",
    formatVersion: 1,
    exportedAt: "2026-12-01T10:00:00.000Z",
    progress: { version: 1, learnedSymbols: ["v-a"], completedLessons: [], quizResults: [], mistakes: {}, flashcards: {}, writingPractice: {}, updatedAt: null },
  };
  await page.getByTestId("import-progress").setInputFiles({ name: "p.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByTestId("import-preview")).toBeVisible();
  await page.getByRole("button", { name: "Replace my progress" }).tap();
  await expect(page.getByTestId("backup-message")).toHaveText("Progress loaded from the file.");
  await expect(page.getByTestId("stat-learned")).toHaveText(/^1\s*\//);
  expect(external).toEqual([]);
});
