# Security

## Secrets

- No credentials in the repository. `.env*` files are git-ignored except `.env.example`, which contains no values.
- Environment variables are validated with zod (`src/modules/config/env.ts`). Validation errors list **variable names only, never values** (unit-tested).
- `SUPABASE_SERVICE_ROLE_KEY` and AI API keys are server-only. `src/server/services.ts` imports `server-only`, so a build fails if a client component imports it.
- Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` may reach the browser. The anon key is safe only together with RLS.
- CI runs gitleaks on every PR and push to `main`.

## Cost protection

- Paid AI providers are blocked unless `AI_ALLOW_PAID_CALLS=true` (see AI_GATEWAY).
- In Stage 00, provider HTTP calls are not implemented at all.
- CI and tests run with the mock provider. A unit test asserts that adapters make no network calls.

## HTTP

- Security headers on all routes: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone and geolocation disabled until features need them).
- `X-Powered-By` is disabled.
- `/api/health` exposes only status, backend kind, default provider id and version. On a configuration error it returns a generic `{status:"error"}` with no details.
- No third-party font or script requests (system fonts).

## Data

- RLS is enabled on all tables, deny by default (see DATA_MODEL). Isolation and no-escalation behaviours are tested.
- Personal data is kept minimal: a display name (optional), locale and script preference.
- Role escalation through profile updates is blocked by the RLS `with check` condition.

## Supply chain

- Exact dependency versions plus a committed `package-lock.json`. CI uses `npm ci`.
- `npm audit` reported 0 vulnerabilities at the Stage 00 install (local run, December 2026).

## Not yet addressed (tracked in OPEN_ISSUES)

- Content Security Policy (needs nonce strategy with Next.js streaming).
- Authentication and session handling (Stage 02).
- Rate limiting and abuse protection for AI endpoints (Stage 04).
- Voice and audio data handling and consent (Stages 07–08).
- Privacy policy and data retention.

## Reporting

Report vulnerabilities privately to the repository owner. Do not open public issues with exploit details.
