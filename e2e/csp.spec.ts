import { expect, test } from "@playwright/test";

/**
 * A-004: the enforced CSP must not break the app, and must actually block
 * what it promises to block. Report-only (strict target) violations are
 * counted and attached to the report as evidence, not asserted.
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

const violations = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __csp: Violation[] }).__csp);

test("CSP headers are present on pages", async ({ request }) => {
  const res = await request.get("/en");
  const enforced = res.headers()["content-security-policy"];
  const reportOnly = res.headers()["content-security-policy-report-only"];
  expect(enforced).toContain("default-src 'self'");
  expect(enforced).toContain("object-src 'none'");
  expect(enforced).toContain("frame-ancestors 'none'");
  expect(enforced).not.toContain("unsafe-eval");
  expect(reportOnly).toBeDefined();
  expect(reportOnly).not.toContain("unsafe-inline");
});

for (const [locale, path] of [["en", "/alphabet"], ["ru", "/alphabet"], ["en", "/write/c-ka"], ["en", "/lessons/l01-simple-vowels"]]) {
  test(`app hydrates and works under the enforced CSP (${locale}${path})`, async ({ page }, testInfo) => {
    await page.goto(`/${locale}${path}`);
    await page.getByTestId("script-switch").getByRole("button", { name: "IAST" }).click();
    await expect(page.getByTestId("script-switch").getByRole("button", { name: "IAST" })).toHaveAttribute("aria-pressed", "true");

    const all = await violations(page);
    const enforced = all.filter((v) => v.disposition === "enforce");
    const reported = all.filter((v) => v.disposition === "report");
    testInfo.annotations.push({
      type: "csp-report-only-violations",
      description: `${reported.length} (${[...new Set(reported.map((v) => v.directive))].join(", ") || "none"})`,
    });
    console.log(`[csp] /${locale}${path}: enforced=${enforced.length} report-only=${reported.length}`);
    expect(enforced).toEqual([]);
  });
}

test("enforced CSP blocks a third-party script injected at runtime", async ({ page }) => {
  await page.goto("/en");
  await page.evaluate(() => {
    const s = document.createElement("script");
    s.src = "https://example.com/evil.js";
    document.head.appendChild(s);
  });
  await expect
    .poll(async () =>
      (await violations(page)).some(
        (v) => v.disposition === "enforce" && v.directive === "script-src-elem" && v.blocked.includes("example.com"),
      ),
    )
    .toBe(true);
});
