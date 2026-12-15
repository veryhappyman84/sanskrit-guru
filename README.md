# Sanskrit Guru AI

An AI-assisted academy for learning Sanskrit: from the first letters of Devanagari to reading classical texts. It is planned to offer personalized lessons, interactive Devanagari practice, voice interaction, gamification, progress tracking and a library of classical texts.

> **Status: Stage 01 (Devanagari Academy, development preview)** with the Stage 01.1 audit fixes, on top of the Stage 00/00.1 foundation (merge commit `bf34e19` on `main`). The release tag `v0.1.0-foundation` has **not been created** on GitHub: creation is deferred by the owner (see [docs/OPEN_ISSUES.md](docs/OPEN_ISSUES.md) B-1). Implemented so far: the Devanagari Academy (alphabet, lessons, practice, flashcards, writing studio, local progress with export/import). All content is AI-generated and unreviewed. Further features arrive in later stages (see [docs/ROADMAP.md](docs/ROADMAP.md)).

## Tech stack

| Area | Choice |
| --- | --- |
| Runtime | Node.js 24 LTS (`.nvmrc`, `engines`) |
| Framework | Next.js 16.5 (App Router, Cache Components), React 19 |
| Language | TypeScript 5.9 (strict) |
| Styling | Tailwind CSS 4 |
| Validation | zod 4 |
| Unit tests | Vitest 5 + Testing Library (jsdom) |
| E2E tests | Playwright 1.66 (Chromium) |
| Database (designed) | PostgreSQL / Supabase: SQL migrations + RLS |
| CI | GitHub Actions |

## Getting started

```bash
nvm use            # Node 24
npm ci
cp .env.example .env.local   # optional: defaults run fully offline
npm run dev        # http://localhost:3000 → redirects to /en or /ru
```

The app runs **without any API keys**: the AI gateway defaults to an offline mock provider and the data layer to an in-memory mock backend.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm run lint` | ESLint (zero warnings allowed) |
| `npm run typecheck` | Generates Next.js route types, then `tsc --noEmit` |
| `npm test` | Vitest unit and component tests |
| `npm run test:e2e` | Playwright smoke tests against the production build (run `npm run build` first) |
| `npm run db:verify` | Applies SQL migrations to a throwaway PostgreSQL DB and runs the database security tests (needs `DATABASE_URL`) |
| `npm run check` | lint + typecheck + unit tests + build |
| `npm run check:fonts` | Glyph coverage of the self-hosted fonts (needs `pip install fonttools brotli`) |
| `npm run check:contrast` | WCAG contrast of the colour palette |
| `npm run screenshots` | Desktop and mobile screenshots of the main screens (server must be running) |

`npm run test:e2e` needs Playwright's Chromium (`npx playwright install chromium`). In a sandbox without browser downloads, point `PLAYWRIGHT_CHROMIUM_EXECUTABLE` at an existing Chromium binary.

## Endpoints

- `/{en|ru}`: home and lesson path. `/` redirects based on `Accept-Language`.
- `/{locale}/alphabet`, `/alphabet/{id}`, `/lessons`, `/lessons/{id}`, `/practice`, `/flashcards`, `/write`, `/write/{id}`, `/progress`, `/content`: the Devanagari Academy (see docs/DEVANAGARI_ACADEMY.md).
- `GET /api/health` returns liveness/readiness JSON (no secrets, no external calls). It returns 200 when healthy and 503 when degraded.

## Repository layout

```
src/
  app/                  Next.js routes ([locale] pages, api/health)
  components/           UI components (AppShell, ScriptPreview)
  modules/              Framework-independent domain modules
    ai/                 AI gateway + provider adapters (mock, ollama, openai, anthropic)
    config/             Environment validation (zod)
    content/            Material provenance model, source registry
    data/               Domain models, repository contracts, mock backend
    health/             Health report
    i18n/               Locales (en, ru), dictionaries, Accept-Language negotiation
    sanskrit/           Devanagari ⇄ IAST transliteration (with diagnostics), reference dataset
    security/           Content Security Policy
  server/               Composition root (server-only)
  proxy.ts              Locale redirect
supabase/
  migrations/           Schema, review-integrity triggers, privileges + RLS (SQL)
  tests/                Supabase stubs + database security tests
e2e/                    Playwright smoke tests
docs/                   Product, architecture, curriculum, data, AI, security docs
```

## Documentation

- [Product vision](docs/PRODUCT_VISION.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Curriculum](docs/CURRICULUM.md)
- [Data model](docs/DATA_MODEL.md)
- [Devanagari Academy](docs/DEVANAGARI_ACADEMY.md)
- [Fonts and licenses](docs/FONTS.md)
- [Screenshots (Stage 01)](docs/screenshots/stage-01/README.md)
- [Transliteration](docs/TRANSLITERATION.md)
- [Linguistic validation](docs/LINGUISTIC_VALIDATION.md) and the [review checklist](docs/LINGUISTIC_REVIEW_CHECKLIST.md)
- [AI gateway](docs/AI_GATEWAY.md)
- [Security](docs/SECURITY.md)
- [Acceptance criteria](docs/ACCEPTANCE_CRITERIA.md)
- [Open issues](docs/OPEN_ISSUES.md)
- [Changelog](CHANGELOG.md)
- [Rules for AI agents and contributors](AGENTS.md)

## Important limitations

- AI-generated Sanskrit content is labelled **unverified** until a qualified human reviewer approves it. The reviewer is TBD, so **nothing is linguistically verified yet**.
- **Pronunciation accuracy is not verified.** No audio or pronunciation testing exists yet.
- Transliteration is rule-based script conversion with explicit diagnostics for lossy and unsupported input. It does not check grammar or spelling.
- Hosting target: Vercel + Supabase (no cloud resources are created yet).
