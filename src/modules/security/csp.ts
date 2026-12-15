/**
 * Content Security Policy (audit A-004). See docs/SECURITY.md → "Content Security Policy".
 *
 * Two policies are sent:
 *
 * 1. ENFORCED baseline (Content-Security-Policy). Blocks all third-party
 *    origins, plugins, framing, <base> hijacking and cross-site form posts.
 *    It still allows inline scripts/styles, because Next.js App Router emits
 *    inline bootstrap/RSC scripts and the app uses static prerendering with
 *    Partial Prerendering (Cache Components). Per the Next.js CSP guide,
 *    nonces require dynamic rendering of every page and are incompatible with
 *    PPR, so a nonce policy cannot be enforced without giving that up.
 *
 * 2. REPORT-ONLY strict target (Content-Security-Policy-Report-Only). No
 *    'unsafe-inline'. Browsers report what the strict policy would block,
 *    without blocking it. This measures the gap until the milestone below.
 *
 * Mandatory milestone: strict (nonce-based) enforcement for all authenticated
 * routes in Stage 02, before any user data is handled; decision for public
 * static routes by Stage 10 (launch). Recorded in docs/OPEN_ISSUES.md.
 */

export interface CspOptions {
  /** Development needs 'unsafe-eval' for React debugging (Next.js docs). */
  isDev: boolean;
  /** Add upgrade-insecure-requests (production over HTTPS, e.g. Vercel). */
  upgradeInsecureRequests: boolean;
  /** Extra origins allowed for fetch/XHR/WebSocket (e.g. Supabase URL in Stage 02). */
  connectSrc?: string[];
}

type Directives = Record<string, string[]>;

function serialize(directives: Directives): string {
  return Object.entries(directives)
    .map(([name, values]) => (values.length ? `${name} ${values.join(" ")}` : name))
    .join("; ");
}

function common(opts: CspOptions): Directives {
  const d: Directives = {
    "default-src": ["'self'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...(opts.connectSrc ?? [])],
    "media-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    "manifest-src": ["'self'"],
    "worker-src": ["'self'", "blob:"],
  };
  if (opts.upgradeInsecureRequests) d["upgrade-insecure-requests"] = [];
  return d;
}

/** Enforced baseline policy (compatible with static prerendering / PPR). */
export function buildEnforcedCsp(opts: CspOptions): string {
  return serialize({
    ...common(opts),
    "script-src": ["'self'", "'unsafe-inline'", ...(opts.isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
  });
}

/** Strict target policy, sent as Report-Only until nonce-based enforcement lands. */
export function buildStrictReportOnlyCsp(opts: CspOptions): string {
  return serialize({
    ...common({ ...opts, upgradeInsecureRequests: false }),
    "script-src": ["'self'", ...(opts.isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'"],
  });
}

export function cspHeaders(opts: CspOptions): Array<{ key: string; value: string }> {
  return [
    { key: "Content-Security-Policy", value: buildEnforcedCsp(opts) },
    { key: "Content-Security-Policy-Report-Only", value: buildStrictReportOnlyCsp(opts) },
  ];
}
