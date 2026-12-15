import { describe, expect, it } from "vitest";
import { buildEnforcedCsp, buildStrictReportOnlyCsp, cspHeaders } from "./csp";

const prod = { isDev: false, upgradeInsecureRequests: true };

function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy.split(";").map((d) => {
      const [name, ...values] = d.trim().split(/\s+/);
      return [name!, values];
    }),
  );
}

describe("CSP (A-004)", () => {
  it("enforced policy locks down origins, plugins, framing and base/form targets", () => {
    const d = directives(buildEnforcedCsp(prod));
    expect(d.get("default-src")).toEqual(["'self'"]);
    expect(d.get("object-src")).toEqual(["'none'"]);
    expect(d.get("frame-ancestors")).toEqual(["'none'"]);
    expect(d.get("base-uri")).toEqual(["'self'"]);
    expect(d.get("form-action")).toEqual(["'self'"]);
    expect(d.has("upgrade-insecure-requests")).toBe(true);
  });

  it("enforced policy allows no third-party script, style, font or connect origins", () => {
    const d = directives(buildEnforcedCsp(prod));
    for (const name of ["script-src", "style-src", "font-src", "connect-src", "img-src"]) {
      expect(d.get(name)!.every((v) => v.startsWith("'") || v === "data:" || v === "blob:")).toBe(true);
    }
  });

  it("'unsafe-eval' only in development", () => {
    expect(buildEnforcedCsp(prod)).not.toContain("unsafe-eval");
    expect(buildEnforcedCsp({ ...prod, isDev: true })).toContain("'unsafe-eval'");
    expect(buildStrictReportOnlyCsp(prod)).not.toContain("unsafe-eval");
  });

  it("strict report-only target has no 'unsafe-inline'", () => {
    const strict = buildStrictReportOnlyCsp(prod);
    expect(strict).not.toContain("unsafe-inline");
    expect(directives(strict).get("script-src")).toEqual(["'self'"]);
  });

  it("extra connect origins are added explicitly", () => {
    const d = directives(buildEnforcedCsp({ ...prod, connectSrc: ["https://example.supabase.co"] }));
    expect(d.get("connect-src")).toEqual(["'self'", "https://example.supabase.co"]);
  });

  it("emits both headers", () => {
    expect(cspHeaders(prod).map((h) => h.key)).toEqual([
      "Content-Security-Policy",
      "Content-Security-Policy-Report-Only",
    ]);
  });
});
