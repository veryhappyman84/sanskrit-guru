# Open Issues

Deviations from the stage specifications, assumptions, limitations and unresolved questions.
Last updated: Stage 00.1 (audit remediation).

## Owner decisions recorded (Stage 00.1)

| # | Decision | Where applied |
| --- | --- | --- |
| 1 | Matveev removed from the mandatory bibliography | CURRICULUM, AGENTS, source registry (a test asserts it is absent) |
| 2 | References: Kochergina, Egenes, Coulson, Macdonell, Whitney, Monier-Williams | `src/modules/content/sources.ts`, CURRICULUM, LINGUISTIC_VALIDATION |
| 3 | Human linguistic reviewer: TBD | LINGUISTIC_VALIDATION: nothing is marked verified |
| 4 | AI cross-validation allowed, never presented as human verification | `aiCrossChecks` / `ai_cross_checks`, schema rules, tests |
| 5 | Hosting: Vercel + Supabase | ARCHITECTURE, DATA_MODEL, CSP (`upgrade-insecure-requests` when `VERCEL=1`) |
| 6 | Secret scanning remains blocking | CI `secrets-scan` job (unchanged) |
| 7 | Public-domain and appropriately licensed translations allowed with documented provenance | `texts.license`, `translation_source_id`, provenance model |
| 8 | No paid services or external cloud resources without authorization | No cloud resources created; CI only |

## Audit items (Stage 00.1)

| Id | Status | Summary |
| --- | --- | --- |
| A-001 | Resolved | Self-referencing profiles policy removed; role protected by column privileges + trigger; 21 DB checks |
| A-002 | Resolved | Unified review columns on all reviewable tables; constraints + `review_guard` trigger; 40 DB checks |
| A-003 | Resolved with documented limits | Detailed API with issues/reversibility; digits, Om, NFC, hiatus, aspirate clusters; 55 unit tests incl. property test |
| A-004 | Partially resolved; enforcement deferred with milestone | Baseline CSP enforced; strict policy Report-Only; strict enforcement mandatory in Stage 02 (see SECURITY.md) |
| A-005 | Resolved | Reference dataset with documented sources and separated buckets; 0 human-reviewed entries |
| A-006 | Resolved | Provenance model (TS + SQL): origin, contributors, sources, license, review, AI cross-checks, revisions |

## Deviations and decisions

| ID | Item | Detail |
| --- | --- | --- |
| D-1 | Initial commit on `main` | The repository was empty. One README commit on `main` (owner-approved). All other work is on `stage-00-foundation`. |
| D-2 | Next.js 16.5.1 instead of 16.5.2 | 16.5.2 was not available in the npm registry used at install time. |
| D-3 | Node 24 LTS | Required by Vitest 5 / jsdom 31. |
| D-4 | AI adapters without network calls | Final interfaces + config checks + mock. HTTP calls deferred. |
| D-5 | Supabase adapter not implemented | Per owner instruction. `DATA_BACKEND=supabase` fails loudly. |
| D-6 | `@supabase/supabase-js` not installed | Needed in Stage 02. |
| D-7 | No Google Fonts | System fonts with Devanagari fallbacks. |
| D-8 | Extra CI jobs | `db-migrations` and `secrets-scan`. |
| D-9 | **Migrations revised in place (Stage 00.1)** | The Stage 00 migrations were never applied to any persistent database and the PR is not merged, so they were rewritten rather than amended with new files. The RLS file was renamed from `…000100_rls_policies.sql` to `…000200_rls_policies.sql`, and `…000100_review_integrity.sql` was added. After the first real application, migrations become append-only. |
| D-10 | `ContentProvenance` replaced by `MaterialProvenance` | The Stage 00 type (`source`, `validationStatus`, `producedBy`) was replaced by the A-006 model. The AI gateway output shape changed accordingly (AI_GATEWAY.md). |
| D-11 | Role changes are server-only | Admins also cannot change roles from a browser session. An admin UI must call a server action that uses `service_role` (Stage 02+). |

## Limitations

| ID | Limitation |
| --- | --- |
| L-1 | **Pronunciation accuracy is not verified.** No audio, no evaluation method. |
| L-2 | Transliteration: Vedic accents, nukta letters and ḻ are passed through and reported, not converted. IAST cannot distinguish C+ह from aspirates (reported as lossy). ॐ → `oṃ` is lossy by design. See TRANSLITERATION.md. |
| L-3 | **No linguistically verified content exists.** The reference dataset has 17 AI-generated word entries (not checked against Monier-Williams) and 7 developer fixtures. Its round-trip tests show converter consistency, not linguistic correctness. |
| L-4 | Database tests run on plain PostgreSQL 16 with stubs, not on real Supabase. They must be re-run on the real project in Stage 02. |
| L-5 | Local E2E used a preinstalled Chromium build (the sandbox blocks Playwright downloads). CI uses the matching Playwright Chromium. |
| L-6 | **CSP:** `'unsafe-inline'` is still allowed for scripts and styles (enforced baseline). Strict policy is Report-Only. The Report-Only policy has no `report-to` endpoint, so violations are visible only in the browser and in E2E. |
| L-7 | Navigation items Learn, Library and Progress are placeholders. |
| L-8 | Bibliographic details (edition, publisher, year) of all six references are intentionally empty and `bibliographyConfirmed = false`. They must be filled from actual copies. Public-domain status of the specific Macdonell edition must be confirmed per jurisdiction. |
| L-9 | `role_of(uuid)` is callable by clients and reveals the coarse role of any user id (SECURITY.md). |
| L-10 | `review_guard` treats every non-metadata column change as a content change, including `order_index` or `course_id` on lessons. Reordering a verified lesson therefore also resets its review. This is conservative by design and can be refined if reviewers find it too strict. |

## Open questions for the owner

| ID | Question |
| --- | --- |
| Q-1 | ~~Matveev reference~~ **Resolved** (removed, decision 1). |
| Q-2 | Who will be the human linguistic reviewer? (TBD, decision 3.) Until then, no content can be verified. |
| Q-3 | ~~Translations policy~~ **Resolved** (decision 7). |
| Q-4 | ~~Hosting~~ **Resolved:** Vercel + Supabase (decision 5). |
| Q-5 | ~~Secret scanning blocking~~ **Resolved:** blocking (decision 6). |
| Q-6 | Stage 01 scope: confirm the Devanagari module (ROADMAP). |
| Q-7 | Should reordering lessons (L-10) be exempt from review reset? |
| Q-8 | Confirm the CSP milestone: strict nonce policy mandatory in Stage 02 for authenticated routes, final decision for static pages by Stage 10. |
