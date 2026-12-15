import { expect, test } from "@playwright/test";

test.describe("smoke", () => {
  test("health endpoint reports ok without secrets", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toContain("no-store");
    const body = await res.json();
    expect(body).toMatchObject({
      status: "ok",
      service: "sanskrit-guru",
      checks: { data: { backend: "mock", ok: true }, ai: { defaultProvider: "mock", configured: true } },
    });
    expect(JSON.stringify(body)).not.toMatch(/key|secret|token/i);
  });

  test("root redirect honours Accept-Language (HTTP level)", async ({ request }) => {
    for (const [header, target] of [
      ["ru-RU,ru;q=0.9", "/ru"],
      ["en-US,en;q=0.9", "/en"],
      ["fr-FR", "/en"],
    ] as const) {
      const res = await request.get("/", { headers: { "Accept-Language": header }, maxRedirects: 0 });
      expect(res.status()).toBeGreaterThanOrEqual(300);
      expect(res.status()).toBeLessThan(400);
      expect(new URL(res.headers()["location"]!, "http://x").pathname).toBe(target);
    }
  });

  test.describe("browser with Russian locale", () => {
    test.use({ locale: "ru-RU" });
    test("root redirects to /ru", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveURL(/\/ru$/);
    });
  });

  test("English home renders shell and script preview", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Learn Sanskrit, step by step");
    await expect(page.getByText("नमस्ते")).toBeVisible();

    await page.getByRole("button", { name: "IAST" }).click();
    await expect(page.getByText("saṃskṛtam")).toBeVisible();
    await expect(page.getByTestId("script-words")).toHaveAttribute("data-script", "iast");
  });

  test("Russian home renders and language switch works", async ({ page }) => {
    await page.goto("/ru");
    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Изучайте санскрит шаг за шагом");

    await page.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(/\/en$/);
  });

  test("security headers are set", async ({ request }) => {
    const res = await request.get("/en");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res.headers()["x-frame-options"]).toBe("DENY");
    expect(res.headers()["x-powered-by"]).toBeUndefined();
  });

  test("unknown locale path returns 404", async ({ request }) => {
    const res = await request.get("/en/does-not-exist");
    expect(res.status()).toBe(404);
  });
});
