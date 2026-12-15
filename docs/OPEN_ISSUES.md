# Open Issues

Deviations from the Stage 00 specification, assumptions, limitations and unresolved questions.

## Deviations and decisions

| ID | Item | Detail |
| --- | --- | --- |
| D-1 | Initial commit on `main` | The repository was empty. One commit with a README was made on `main` (owner-approved). All other work is on `stage-00-foundation`. |
| D-2 | Next.js 16.5.1 instead of 16.5.2 | `create-next-app@16.5.2` generated `next@16.5.2`, but that version was not yet available in the npm registry used (the `latest` tag for `next` was 16.5.1). Pinned `next` and `eslint-config-next` to 16.5.1. |
| D-3 | Node 24 LTS | Vitest 5 / jsdom 31 require Node ≥ 24.15 (per the Next.js testing guide). Pinned via `.nvmrc` = `24` and `engines`. |
| D-4 | AI adapters without network calls | "Prepare interfaces" was implemented as the final interfaces + config checks + mock provider. HTTP calls are deferred to avoid untested or paid calls. |
| D-5 | Supabase adapter not implemented | Per owner instruction: schema, migrations, RLS, models and a mock only. `DATA_BACKEND=supabase` fails loudly. |
| D-6 | `@supabase/supabase-js` not installed | Not needed until the real adapter exists (Stage 02). |
| D-7 | No Google Fonts | The `create-next-app` template used `next/font/google`. It was replaced by system fonts with Devanagari fallbacks (privacy, offline builds). Rendering quality depends on the fonts installed on the user's system. |
| D-8 | Extra CI jobs | Added `db-migrations` (PostgreSQL 16 RLS checks) and `secrets-scan` (gitleaks) beyond the required lint/type/test/e2e. |

## Limitations

| ID | Limitation |
| --- | --- |
| L-1 | **Pronunciation accuracy is not verified.** No audio exists, and no pronunciation evaluation method has been chosen. |
| L-2 | The transliterator covers classical Sanskrit letters only. Vedic accents, nukta letters, ḻ, and the rare ambiguity of "a"+"i"/"a"+"u" vs diphthongs "ai"/"au" in IAST input are **not handled**. (Standard IAST uses a diaeresis, as in "aï", for the hiatus. This is not supported yet.) |
| L-3 | Transliteration test pairs were written by the developer (an AI agent). They test conversion rules, not linguistic correctness, and should be reviewed by a Sanskrit specialist. |
| L-4 | RLS is verified on plain PostgreSQL 16 with stubs for `auth.uid()`, `anon` and `authenticated`, not on a real Supabase instance. |
| L-5 | Local E2E runs used a preinstalled Chromium build (`PLAYWRIGHT_CHROMIUM_EXECUTABLE`), because the sandbox blocks Playwright browser downloads. CI uses the browser that matches Playwright 1.66. |
| L-6 | No Content Security Policy yet. |
| L-7 | Navigation items Learn, Library and Progress are placeholders (disabled). |

## Open questions for the owner

| ID | Question |
| --- | --- |
| Q-1 | **Matveev:** which work is meant (author's full name and title)? Which methodological features should we adopt? Kochergina and Egenes are described in general terms only and should be confirmed by a qualified teacher. |
| Q-2 | Who will act as the **linguistic reviewer** for curated and AI content? |
| Q-3 | Russian translations of classical texts: our own translations only, or openly licensed ones as well? |
| Q-4 | Hosting target (Vercel, self-hosted, other) and domain. This affects CSP, headers and deployment in Stage 10. |
| Q-5 | Should the gitleaks CI job be blocking, as it is now? |
| Q-6 | Stage 01 scope: confirm the Devanagari module as the next stage (see ROADMAP). |
