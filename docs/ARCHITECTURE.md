# Architecture

## Overview

```
Browser
  │
  ▼
Next.js 16 (App Router, Cache Components)
  ├─ src/proxy.ts                 locale negotiation → /{en|ru}/...
  ├─ src/app/[locale]/*           pages (Server Components) + client islands
  ├─ src/app/api/health           GET health probe
  └─ src/server/services.ts       composition root (server-only)
          │
          ├─ modules/config       env validation (zod)
          ├─ modules/ai           AIGateway ─▶ AIProvider (mock | ollama | openai | anthropic)
          ├─ modules/data         DataBackend ─▶ (mock | supabase*)
          ├─ modules/content      material provenance model & source registry
          ├─ modules/sanskrit     transliteration (with diagnostics) & reference dataset
          ├─ modules/security     CSP policies
          ├─ modules/devanagari   alphabet dataset, lessons, exercises, progress, drawing model (Stage 01)
          ├─ modules/i18n         locales, dictionaries, negotiation
          └─ modules/health       health report
```
`*` designed, not implemented in Stage 00.

## Layering rules

1. **`src/modules/*` is framework-independent.** Modules do not import from `next/*`. That makes them unit-testable and reusable, for example by a future mobile client or worker.
2. **Routes and components are thin.** They read params, call modules or services, and render.
3. **Dependency inversion.** Code depends on interfaces (`AIProvider`, `AIGateway`, `DataBackend`, repositories). Concrete adapters are chosen only in `src/server/services.ts` from the validated environment.
4. **Server-only boundary.** `src/server/*` imports `server-only`, so a build fails if client code imports it. Secrets never reach the client bundle.

## Key decisions

| Decision | Reason |
| --- | --- |
| Path-based locales (`/en`, `/ru`) with `generateStaticParams` | Static prerendering of both locales and shareable URLs. Follows the official Next.js i18n guide. |
| Own minimal Accept-Language negotiation | No extra dependencies. Two locales do not need a library. |
| JSON dictionaries typed with `satisfies` | A missing or extra Russian key is a compile error. |
| Devanagari as canonical storage form, IAST derived/stored | One source of truth. IAST stays available for search and learners. |
| Rule-based transliterator | Deterministic and testable. No AI involved in script conversion. |
| AI gateway with paid-call gate | Providers can be swapped by configuration. Accidental spend is impossible by default. |
| Provenance on every AI output | Keeps AI content separate from reviewed content (see CURRICULUM, DATA_MODEL). |
| Mock adapters for AI and data | The app, tests and CI run fully offline with no credentials. |
| System fonts with Devanagari fallbacks | No third-party font requests (privacy, offline builds). |
| Node 24 LTS | Required by Vitest 5 / jsdom 31. Compatible with Next 16 (Node ≥ 20.9). |
| Baseline CSP enforced + strict CSP report-only | Nonce CSP is incompatible with PPR (Next.js docs); see SECURITY.md for the milestone. |
| Review integrity in the database (triggers) | Rules hold no matter which client or server code writes. |
| Hosting: Vercel + Supabase | Owner decision (Stage 00.1). |

## Request flow examples

**Page:** `/` → `proxy.ts` negotiates the locale and redirects to `/ru`. `[locale]/layout.tsx` validates the locale and loads the dictionary. The page renders, and `ScriptPreview` (a client component) converts Devanagari to IAST in the browser.

**Health:** `GET /api/health` → `connection()` (request time) → `getServices()` → `getHealthReport()` pings the data backend and checks AI configuration. No provider call is made. The response is JSON with `Cache-Control: no-store`.

## Testing strategy

| Layer | Tool | Location |
| --- | --- | --- |
| Domain modules | Vitest (node) | `src/modules/**/*.test.ts` |
| Client components | Vitest + Testing Library (jsdom) | `src/components/*.test.tsx` |
| App smoke | Playwright against `next start` | `e2e/` |
| SQL schema, RLS, triggers | psql against PostgreSQL 16 (97 checks) | `supabase/tests/`, `scripts/verify-migrations.sh` |
| CSP | Vitest (policy) + Playwright (enforcement, violations) | `src/modules/security/`, `e2e/csp.spec.ts` |

The Next.js docs note that async Server Components are not supported by Vitest, so pages are covered by E2E tests.

## CI

`.github/workflows/ci.yml` runs on pull requests and pushes to `main`. The jobs are: `quality` (lint, typecheck, unit tests, build), `e2e` (uses the build artifact), `db-migrations` (PostgreSQL 16 service) and `secrets-scan` (gitleaks). CI runs with `AI_ALLOW_PAID_CALLS=false`.
