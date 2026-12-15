# Security

## Secrets

- No credentials in the repository. `.env*` files are git-ignored except `.env.example`, which contains no values.
- Environment variables are validated with zod (`src/modules/config/env.ts`). Errors list **variable names only, never values** (unit-tested).
- `SUPABASE_SERVICE_ROLE_KEY` and AI API keys are server-only. `src/server/services.ts` imports `server-only`.
- Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` may reach the browser. The anon key is safe only together with RLS.
- CI runs gitleaks on every PR and push to `main`. **The job is blocking** (owner decision).
- The CI `db-migrations` job uses a throwaway PostgreSQL container with the password `postgres`. It is not a real credential.

## Cost protection

- Paid AI providers are blocked unless `AI_ALLOW_PAID_CALLS=true`. Provider HTTP calls are not implemented yet.
- No paid services or external cloud resources without authorization (owner decision). CI uses only GitHub-hosted runners and public container images.

## HTTP headers

| Header | Value |
| --- | --- |
| `Content-Security-Policy` | Enforced baseline (below) |
| `Content-Security-Policy-Report-Only` | Strict target (below) |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `X-Powered-By` | removed |

## Content Security Policy (A-004)

Implementation: `src/modules/security/csp.ts`, applied in `next.config.ts`. Tests: `csp.test.ts` (unit) and `e2e/csp.spec.ts`.

### Enforced now (baseline)

```
default-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self';
media-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'; manifest-src 'self'; worker-src 'self' blob:;
script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
upgrade-insecure-requests   (only when VERCEL=1, i.e. HTTPS)
```

What it gives now: no third-party scripts, styles, fonts, images or connections. No plugins, no framing (clickjacking), no `<base>` hijacking, and no cross-site form posts. E2E tests check that the app hydrates and works with **0 enforced violations**, and that a third-party script injected at runtime is **blocked**.

### Strict target (sent as Report-Only)

Same as above, but `script-src 'self'; style-src 'self'` (no `'unsafe-inline'`). Browsers report what this policy would block, without blocking it. In the local E2E run (Chromium), each page produced **11** report-only violations: Next.js's inline bootstrap and RSC scripts and styles.

### Why strict enforcement is deferred

The app relies on static prerendering with **Partial Prerendering (Cache Components)**. The Next.js 16 CSP guide (`node_modules/next/dist/docs/app/guides/content-security-policy.md`) states that:

- nonces require **dynamic rendering of every page**, and
- **PPR is incompatible with nonce-based CSP**.

The experimental SRI (hash) mode covers script files, not the inline RSC payload scripts. Enforcing `script-src` without `'unsafe-inline'` today would therefore mean giving up static rendering and PPR for public pages.

What `'unsafe-inline'` still leaves open: an XSS that injects an inline `<script>` would execute. Mitigations in place: React escapes output by default, no `dangerouslySetInnerHTML` is used, and no user-generated HTML exists yet.

### zod and the CSP (Stage 01 finding)

zod 4 tests whether `new Function()` is allowed in order to enable a faster validator. In the browser that test is a script `eval`, which the enforced CSP blocks. Stage 01 put zod into the client bundle (progress validation), and the CSP E2E test caught the enforced violation. zod now runs in `jitless` mode (`src/modules/config/zod.ts`), and the violation count is back to 0.

### Mandatory milestone

- **Stage 02 (authentication). Mandatory before any user data is handled:** authenticated routes are dynamically rendered and must use the nonce-based strict policy (`script-src 'self' 'nonce-…' 'strict-dynamic'`, `style-src 'self' 'nonce-…'`), with `connect-src` extended to the Supabase URL. Acceptance requires E2E tests with 0 violations under enforcement.
- **Stage 10 (launch) at the latest:** decide for the public static pages, choosing between nonce + dynamic rendering or a hash-based approach if Next.js supports one for inline scripts by then. Report-Only data is used for that decision.

## Database (A-001, A-002)

See DATA_MODEL.md: deny-by-default privileges, RLS, column-level grants, review-integrity triggers, no client EXECUTE on internal functions (SEC-021) and 114 automated checks.

- **Only a human reviewer in their own session can verify, reject or publish** (owner decision 1). The server, AI pipelines and migrations cannot. That includes acting "on behalf of" a reviewer, passing a reviewer id, and running as `service_role` with a forged JWT subject. All of these are covered by negative tests.
- **Server writes are attributed** (on behalf of a user, or as system) and must state a reason. Independence is checked against the full edit history, so clearing `last_edited_by` through a system edit cannot be used to self-review (test SRV-07).
- **Trust boundary:** these controls bind the API roles (`anon`, `authenticated`, `service_role`). Anyone with database-owner or superuser access (direct SQL, Supabase dashboard) can disable triggers. That access must be restricted and audited (Stage 02/10).

- `role_of(uuid)` is callable by clients (triggers and policies need it). It reveals only the coarse role (learner, reviewer or admin) of a given user id. This is accepted for now and should be revisited if roles become sensitive.

## Supply chain

- Exact dependency versions plus a committed `package-lock.json`. CI uses `npm ci`.
- `npm audit`: 0 vulnerabilities (local run, Stage 00.1).

## Not yet addressed

Authentication and sessions (Stage 02), rate limiting for AI endpoints (Stage 04), voice data consent (Stages 07–08), privacy policy and data retention, and CSP reporting endpoint (Report-Only currently has no `report-to` target, so violations are visible only in the browser).

## Reporting

Report vulnerabilities privately to the repository owner. Do not open public issues with exploit details.

## Local progress is untrusted (A01-001, A01-004)

Learner progress lives in browser storage and can be imported from a file. Both are under the user's full control. The app validates them for consistency, but they are **not** trusted evidence of achievement. Server-side XP, streaks or certificates (later stages) must be derived from server-verified events only. Import makes no network requests.
