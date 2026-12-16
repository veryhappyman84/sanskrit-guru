import { expect, test, type Page } from "@playwright/test";
import { generateQuiz, seedFor } from "../src/modules/devanagari/exercises";
import { getLesson } from "../src/modules/devanagari/lessons";

/**
 * Devanagari Academy (Stage 01) end-to-end tests, desktop Chromium.
 * Quiz answers are computed independently from the same deterministic generator
 * the app uses (no AI, no hidden answers in the DOM).
 */

async function answerLessonQuiz(page: Page, lessonId: string, mode: "correct" | "wrong") {
  const lesson = getLesson(lessonId)!;
  const quiz = generateQuiz({ symbolIds: lesson.symbolIds, type: "mixed", count: 10, seed: seedFor(`lesson:${lessonId}`, 0) });
  for (const q of quiz) {
    await expect(page.getByTestId("quiz")).toHaveAttribute("data-question-id", q.id);
    const target = mode === "correct" ? q.correctOptionId : q.options.find((o) => o.id !== q.correctOptionId)!.id;
    const n = q.options.findIndex((o) => o.id === target) + 1;
    await page.getByTestId("quiz").focus();
    await page.keyboard.press(String(n));
    await expect(page.getByTestId("quiz-feedback")).toHaveAttribute("data-correct", String(mode === "correct"));
    await page.keyboard.press("Enter"); // focus is on the "next" button
  }
}

test.describe("alphabet explorer", () => {
  test("shows the complete alphabet in traditional groups", async ({ page }) => {
    await page.goto("/en/alphabet");
    await expect(page.locator('[data-testid^="tile-v-"]')).toHaveCount(14);
    await expect(page.locator('[data-testid^="tile-c-"]')).toHaveCount(33);
    await expect(page.locator('[data-testid^="tile-m-"]')).toHaveCount(13);
    await expect(page.locator('[data-testid^="tile-s-"]')).toHaveCount(6);
    await expect(page.locator('[data-testid^="tile-d-"]')).toHaveCount(10);
    await expect(page.locator('[data-testid^="tile-j-"]')).toHaveCount(12);
    const grid = page.getByTestId("varga-grid");
    await expect(grid.getByRole("rowheader")).toHaveText([/Velars/, /Palatals/, /Retroflexes/, /Dentals/, /Labials/]);
    await expect(grid.getByRole("columnheader")).toHaveCount(5);
    await expect(page.getByTestId("tile-v-rr")).toContainText("rare");
  });

  test("opens a symbol page with details, syllables and provenance label", async ({ page }) => {
    await page.goto("/en/alphabet");
    await page.getByTestId("tile-c-kha").click();
    await expect(page).toHaveURL(/\/en\/alphabet\/c-kha$/);
    const article = page.getByTestId("symbol-page");
    await expect(article).toContainText("U+0916");
    await expect(article).toContainText("voiceless aspirated stop");
    await expect(article).toContainText("not a verified pronunciation guide");
    await expect(page.getByTestId("provenance-badge")).toHaveAttribute("data-bucket", "ai");
    await expect(page.getByTestId("provenance-badge")).toHaveText(/AI-generated, not reviewed by a linguist/);
    await page.getByRole("link", { name: /Next:/ }).click();
    await expect(page).toHaveURL(/\/c-ga$/);
  });

  test("script switch changes every Sanskrit text and is remembered", async ({ page }) => {
    await page.goto("/en/alphabet");
    const tile = page.getByTestId("tile-c-ka");
    await expect(tile.locator("[data-script]").first()).toHaveAttribute("data-script", "devanagari");
    await page.getByTestId("script-switch").getByRole("button", { name: "IAST" }).click();
    await expect(tile.locator("[data-script]").first()).toHaveAttribute("data-script", "iast");
    await expect(tile.locator("[data-script]").first()).toHaveText("ka");
    await page.reload();
    await expect(page.getByTestId("tile-c-ka").locator("[data-script]").first()).toHaveAttribute("data-script", "iast");
  });

  test("marking a symbol as learned persists across reloads", async ({ page }) => {
    await page.goto("/en/alphabet/v-a");
    await page.getByTestId("learned-toggle").click();
    await expect(page.getByTestId("learned-toggle")).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(page.getByTestId("learned-toggle")).toHaveAttribute("aria-pressed", "true");
    await page.goto("/en/progress");
    await expect(page.getByTestId("stat-learned")).toContainText("1");
  });
});

test.describe("lessons, quizzes and progress", () => {
  test("a lesson quiz can be passed with the keyboard and the lesson is saved as completed", async ({ page }) => {
    await page.goto("/en/lessons/l03-velars");
    await answerLessonQuiz(page, "l03-velars", "correct");
    await expect(page.getByTestId("quiz-result")).toHaveAttribute("data-score", "100");
    await expect(page.getByText("Lesson completed.")).toBeVisible();
    await page.goto("/en/lessons");
    await expect(page.locator('[data-lesson-id="l03-velars"]')).toHaveAttribute("data-completed", "true");
    await page.reload();
    await expect(page.locator('[data-lesson-id="l03-velars"]')).toHaveAttribute("data-completed", "true");
  });

  test("wrong answers are recorded as mistakes; reset requires confirmation", async ({ page }) => {
    await page.goto("/en/lessons/l01-simple-vowels");
    await answerLessonQuiz(page, "l01-simple-vowels", "wrong");
    await expect(page.getByTestId("quiz-result")).toHaveAttribute("data-score", "0");
    await page.goto("/en/progress");
    await expect(page.getByTestId("stat-quizzes")).toContainText("1");
    await expect(page.getByTestId("mistake-list").locator("li").first()).toBeVisible();

    await page.getByRole("button", { name: "Reset progress" }).click();
    await page.getByRole("button", { name: "Keep progress" }).click();
    await expect(page.getByTestId("stat-quizzes")).toContainText("1");
    await page.getByRole("button", { name: "Reset progress" }).click();
    await page.getByRole("button", { name: "Delete progress" }).click();
    await expect(page.getByText("Progress deleted.")).toBeVisible();
    await expect(page.getByTestId("stat-quizzes")).toContainText("0");
    await page.reload();
    await expect(page.getByTestId("stat-quizzes")).toContainText("0");
  });

  test("practice: choose an exercise type and get immediate feedback", async ({ page }) => {
    await page.goto("/en/practice");
    await page.getByLabel("Read syllables").check();
    await page.getByRole("button", { name: "Start practice" }).click();
    await expect(page.getByTestId("quiz")).toHaveAttribute("data-question-type", "syllable_reading");
    await page.getByTestId("quiz-option").first().click();
    await expect(page.getByTestId("quiz-feedback")).toBeVisible();
    await expect(page.getByTestId("quiz-feedback")).toContainText("→");
  });

  test("flashcards: flip with the keyboard and move the card between boxes", async ({ page }) => {
    await page.goto("/en/flashcards");
    const card = page.getByTestId("flashcard");
    const first = await card.getAttribute("data-symbol-id");
    await card.getByRole("button", { name: "Show answer" }).focus();
    await page.keyboard.press("Enter");
    await expect(card).toHaveAttribute("data-flipped", "true");
    await expect(page.getByTestId("flashcard-answer")).toBeVisible();
    await page.getByRole("button", { name: "I knew it" }).click();
    await expect(page.getByTestId("flashcard")).not.toHaveAttribute("data-symbol-id", first!);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("sanskrit-guru.progress")!));
    expect(stored.flashcards[first!]).toEqual({ box: 2, reviews: 1 });
  });
});

test.describe("writing studio", () => {
  test("mouse drawing with undo, redo, clear and keyboard shortcuts", async ({ page }) => {
    await page.goto("/en/write/c-ka");
    const canvas = page.getByTestId("writing-canvas");
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.3, { steps: 10 });
    await page.mouse.up();
    await expect(canvas).toHaveAttribute("data-strokes", "1");
    await expect(canvas).toHaveAttribute("data-last-pointer", "mouse");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(canvas).toHaveAttribute("data-strokes", "0");
    await page.getByRole("button", { name: "Redo" }).focus();
    await page.keyboard.press("Enter");
    await expect(canvas).toHaveAttribute("data-strokes", "1");
    await page.keyboard.press("Control+z");
    await expect(canvas).toHaveAttribute("data-strokes", "0");
    await page.keyboard.press("Control+Shift+z");
    await expect(canvas).toHaveAttribute("data-strokes", "1");
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(canvas).toHaveAttribute("data-strokes", "0");
    // The canvas really received ink: sample pixels after a new stroke.
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.8, { steps: 10 });
    await page.mouse.up();
    const inked = await canvas.evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
      return n;
    });
    expect(inked).toBeGreaterThan(100);
  });

  test("stylus input (pen pointer with pressure) draws a stroke", async ({ page }) => {
    await page.goto("/en/write/v-a");
    const canvas = page.getByTestId("writing-canvas");
    await canvas.evaluate((c: HTMLCanvasElement) => {
      const r = c.getBoundingClientRect();
      const ev = (type: string, x: number, y: number) =>
        c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "pen", pointerId: 7, pressure: 0.9, clientX: r.left + x, clientY: r.top + y, button: 0 }));
      ev("pointerdown", 40, 40);
      ev("pointermove", 120, 90);
      ev("pointermove", 200, 160);
      ev("pointerup", 200, 160);
    });
    await expect(canvas).toHaveAttribute("data-strokes", "1");
    await expect(canvas).toHaveAttribute("data-last-pointer", "pen");
    await expect(page.getByTestId("guide-note")).toContainText("not assessed");
  });
});

test.describe("localization, provenance and fonts", () => {
  test("language switch keeps the current page", async ({ page }) => {
    await page.goto("/en/alphabet/c-ka");
    await page.getByRole("link", { name: "Русский" }).click();
    await expect(page).toHaveURL(/\/ru\/alphabet\/c-ka$/);
    // Next.js keeps the previous route mounted but hidden after client navigation, so target the visible one.
    await expect(page.getByTestId("symbol-page").filter({ visible: true })).toContainText("Место образования");
    await expect(page.getByTestId("provenance-badge").filter({ visible: true })).toHaveText(/Создано ИИ, не проверено лингвистом/);
  });

  test("every main page shows the development-preview banner in both languages", async ({ page }) => {
    for (const locale of ["en", "ru"]) {
      for (const path of ["", "/alphabet", "/lessons", "/practice", "/flashcards", "/write", "/progress", "/content"]) {
        await page.goto(`/${locale}${path}`);
        await expect(page.getByTestId("preview-banner"), `${locale}${path}`).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
      }
    }
  });

  test("content page shows the four labels and no human-reviewed content", async ({ page }) => {
    await page.goto("/en/content");
    const buckets = page.getByTestId("content-buckets");
    await expect(buckets.locator("[data-bucket]")).toHaveCount(4);
    await expect(buckets.locator('[data-bucket="human"]')).toHaveAttribute("data-count", "0");
    await expect(buckets.locator('[data-bucket="fixture"]')).toHaveAttribute("data-count", "7");
    expect(Number(await buckets.locator('[data-bucket="ai"]').getAttribute("data-count"))).toBeGreaterThan(88);
  });

  test("self-hosted fonts load and no third-party font requests are made", async ({ page }) => {
    const external: string[] = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.hostname !== "127.0.0.1") external.push(r.url());
    });
    await page.goto("/en/alphabet/c-ka");
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      await document.fonts.load('400 32px "Noto Sans Devanagari"', "क");
      await document.fonts.load('400 16px "Noto Sans"', "ṛṃḥ");
      return {
        deva: document.fonts.check('400 32px "Noto Sans Devanagari"', "क"),
        iast: document.fonts.check('400 16px "Noto Sans"', "ṛṃḥṅ"),
        loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")),
      };
    });
    expect(fonts.deva).toBe(true);
    expect(fonts.iast).toBe(true);
    expect(fonts.loaded).toContain("Noto Sans Devanagari");
    expect(fonts.loaded).toContain("Noto Sans");
    expect(external).toEqual([]);
  });

  test("keyboard: skip link and focus order reach the main navigation", async ({ page }) => {
    await page.goto("/en/alphabet");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
  });
});

test.describe("progress backup (A01-004)", () => {
  test("export downloads a versioned file; import shows a preview and replaces only after confirmation; no network", async ({ page }) => {
    const external: string[] = [];
    page.on("request", (r) => {
      if (new URL(r.url()).hostname !== "127.0.0.1") external.push(r.url());
    });
    await page.goto("/en/alphabet/v-a");
    await page.getByTestId("learned-toggle").click();
    await expect(page.getByTestId("learned-toggle")).toHaveAttribute("aria-pressed", "true");
    await page.goto("/en/progress");

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-progress").click()]);
    expect(download.suggestedFilename()).toMatch(/^sanskrit-guru-progress-\d{4}-\d{2}-\d{2}\.json$/);
    const exported = JSON.parse(await (await import("node:fs/promises")).readFile((await download.path())!, "utf8"));
    expect(exported.format).toBe("sanskrit-guru-progress");
    expect(exported.formatVersion).toBe(2);
    expect(exported.progress.version).toBe(2);
    expect(exported.progress.learnedSymbols).toEqual(["v-a"]);

    // A malformed file is rejected and nothing changes.
    await page.getByTestId("import-progress").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"format":"other"}') });
    await expect(page.getByTestId("backup-message")).toHaveAttribute("data-kind", "error");
    await expect(page.getByTestId("import-preview")).toHaveCount(0);

    // A valid file with different progress: preview, cancel, then confirm.
    exported.progress.learnedSymbols = ["v-a", "v-aa", "v-i"];
    const buffer = Buffer.from(JSON.stringify(exported));
    await page.getByTestId("import-progress").setInputFiles({ name: "p.json", mimeType: "application/json", buffer });
    await expect(page.getByTestId("import-preview")).toBeVisible();
    await expect(page.getByTestId("incoming-learnedSymbols")).toHaveText("3");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("stat-learned")).toHaveText(/^1\s*\//);

    await page.getByTestId("import-progress").setInputFiles({ name: "p.json", mimeType: "application/json", buffer });
    await page.getByRole("button", { name: "Replace my progress" }).click();
    await expect(page.getByTestId("stat-learned")).toHaveText(/^3\s*\//);
    await page.reload();
    await expect(page.getByTestId("stat-learned")).toHaveText(/^3\s*\//);
    expect(external).toEqual([]);
  });
});

test("ॐ page explains ॐ, ओं and oṃ and marks the note as unreviewed", async ({ page }) => {
  for (const [locale, text] of [["en", "not been checked by a human linguist"], ["ru", "не проверена лингвистом"]] as const) {
    await page.goto(`/${locale}/alphabet/s-om`);
    const note = page.getByTestId("om-note").filter({ visible: true });
    await expect(note).toBeVisible();
    await expect(note).toContainText("ओं");
    await expect(note).toContainText("oṃ");
    await expect(note.getByTestId("om-note-unreviewed")).toContainText(text);
  }
});
