// Capture desktop and mobile screenshots of the main screens against a running server.
// Usage: BASE_URL=http://127.0.0.1:3100 node scripts/screenshots.mjs [outDir] [locale]
// Uses PLAYWRIGHT_CHROMIUM_EXECUTABLE if set (sandboxed environments).
import { chromium, devices } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const OUT = process.argv[2] ?? "docs/screenshots/stage-01";
const LOCALES = (process.argv[3] ?? "en,ru").split(",");
mkdirSync(OUT, { recursive: true });

const SCREENS = [
  ["home", "/"],
  ["alphabet", "/alphabet"],
  ["symbol-ka", "/alphabet/c-ka"],
  ["symbol-conjunct-ksa", "/alphabet/j-ksa"],
  ["lessons", "/lessons"],
  ["lesson-quiz", "/lessons/l03-velars"],
  ["practice", "/practice"],
  ["flashcards", "/flashcards"],
  ["write", "/write/c-ka"],
  ["progress", "/progress"],
  ["content", "/content"],
];

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
const profiles = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  mobile: { ...devices["iPhone 13"], defaultBrowserType: undefined },
};
for (const [profileName, profile] of Object.entries(profiles)) {
  const { defaultBrowserType: _ignored, ...ctxOpts } = profile;
  const ctx = await browser.newContext({ ...ctxOpts, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  for (const locale of LOCALES) {
    for (const [name, path] of SCREENS) {
      await page.goto(`${BASE}/${locale}${path === "/" ? "" : path}`, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      if (name === "lesson-quiz") {
        await page.getByTestId("quiz").scrollIntoViewIfNeeded();
        await page.getByTestId("quiz-option").first().click();
      }
      if (name === "write") {
        const box = await page.getByTestId("writing-canvas").boundingBox();
        await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.3, { steps: 12 });
        await page.mouse.up();
      }
      const file = join(OUT, `${profileName}-${locale}-${name}.png`);
      // Desktop: full page. Mobile: the visible screen only, because full-page captures paint the
      // fixed bottom navigation in the middle of long pages, which is not what users see.
      const fullPage = profileName === "desktop" && name !== "lesson-quiz" && name !== "write";
      await page.screenshot({ path: file, fullPage });
      console.log(file);
    }
  }
  await ctx.close();
}
await browser.close();
