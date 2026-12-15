import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${PORT}`;

/**
 * E2E smoke tests run against the production build (`next start`).
 * PLAYWRIGHT_CHROMIUM_EXECUTABLE lets sandboxed environments without browser
 * downloads point at a preinstalled Chromium. CI uses `npx playwright install`.
 */
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: /\.(mobile|webkit)\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"], launchOptions: { executablePath } },
    },
    {
      // Chromium-based phone profile (touch enabled; CDP-based touch tests live here).
      name: "mobile",
      testMatch: /\.mobile\.spec\.ts$/,
      use: { ...devices["Pixel 7"], launchOptions: { executablePath } },
    },
    {
      // A01-003: Safari engine (Playwright WebKit) with an iPhone profile. Emulation, not a physical device.
      // Needs `npx playwright install webkit`; runs in CI (job "e2e-webkit"), selected with --project=webkit.
      name: "webkit",
      testMatch: /\.webkit\.spec\.ts$/,
      use: { ...devices["iPhone 13"] },
    },
  ],
  webServer: {
    command: `npm run start -- --port ${PORT} --hostname 127.0.0.1`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { AI_DEFAULT_PROVIDER: "mock", DATA_BACKEND: "mock", AI_ALLOW_PAID_CALLS: "false" },
  },
});
