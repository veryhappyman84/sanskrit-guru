import type { NextConfig } from "next";
import { cspHeaders } from "./src/modules/security/csp";

const isDev = process.env.NODE_ENV === "development";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    // Microphone stays disabled until the voice feature (future stage) opts in.
    value: "camera=(), microphone=(), geolocation=()",
  },
  // A-004: enforced baseline CSP + strict Report-Only target. See src/modules/security/csp.ts.
  ...cspHeaders({
    isDev,
    // Only on Vercel (HTTPS). Local `next start` over http://127.0.0.1 must not be upgraded.
    upgradeInsecureRequests: process.env.VERCEL === "1",
  }),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
