# Open Issues

Deviations from the stage specifications, assumptions, limitations and unresolved questions.
Last updated: Stage 00.1 final conditions (before merge of PR #1).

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

## Owner decisions recorded (Stage 00.1 final conditions)

| # | Decision | Where applied |
| --- | --- | --- |
| F-1 | Server never verifies, rejects or publishes; only a human reviewer in their own session | migration 000300, tests A002-05…16 |
| F-2 | Server edits allowed for import, migration and system work, with attribution (on behalf of a user / system), a reason, revision bump and reset; no self-review bypass; full editor history kept | migration 000300, tests SRV-01…12 |
| F-3 | Changing only `order_index` keeps verification and publication and is logged separately; `course_id` and mixed changes reset review | migration 000300, tests ORD-01…10 |
| F-4 | Stage 01 font: `@fontsource/noto-sans-devanagari` (implementation deferred to Stage 01) | — |
| F-5 | CSP milestones approved: Stage 02 (authenticated pages), Stage 10 (public pages); reassess earlier if public pages get user-generated or dynamic AI content | SECURITY.md |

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
| D-12 | Final 00.1 changes as a new migration | `20261215000300_review_attribution.sql` replaces `review_guard` / `record_revision` and adds history columns, instead of editing 000100 again. Migrations are append-only from now on. |
| D-13 | Order exception for all ordered tables | The `order_index` exception (F-3) applies to lessons, glyphs and text passages, not only lessons, because ordering is not linguistic content in any of them. This is an interpretation of the owner's decision; easy to restrict to lessons if preferred. |
| D-14 | Stricter independence rule | Anyone who **ever** created or edited a row cannot verify it, not only the edits since the last verification. This is safer and simpler; it may be relaxed if reviewer capacity becomes a problem. |
| D-15 | Publishing is also human-reviewer-only | The decision text names verification. Publishing was placed under the same rule because otherwise the server could publish verified content. The server may still unpublish. |

## Limitations

| ID | Limitation |
| --- | --- |
| L-1 | **Pronunciation accuracy is not verified.** No audio, no evaluation method. |
| L-2 | Transliteration: Vedic accents, nukta letters and ḻ are passed through and reported, not converted. IAST cannot distinguish C+ह from aspirates (reported as lossy). ॐ → `oṃ` is lossy by design. See TRANSLITERATION.md. |
| L-3 | **No linguistically verified content exists.** The reference dataset has 17 AI-generated word entries (not checked against Monier-Williams) and 7 developer fixtures. Its round-trip tests show converter consistency, not linguistic correctness. |
| L-4 | Database tests run on plain PostgreSQL 16 with stubs, not on real Supabase. See DATA_MODEL.md → "Supabase integration limitations" (6 items: real `auth.uid()`, role detection paths, setting `app.change_reason`/`app.on_behalf_of` per transaction, owner/superuser trust boundary, reviewer appointment). |
| L-5 | Local E2E used a preinstalled Chromium build (the sandbox blocks Playwright downloads). CI uses the matching Playwright Chromium. |
| L-6 | **CSP:** `'unsafe-inline'` is still allowed for scripts and styles (enforced baseline). Strict policy is Report-Only. The Report-Only policy has no `report-to` endpoint, so violations are visible only in the browser and in E2E. |
| L-7 | Navigation items Learn, Library and Progress are placeholders. |
| L-8 | Bibliographic details (edition, publisher, year) of all six references are intentionally empty and `bibliographyConfirmed = false`. They must be filled from actual copies. Public-domain status of the specific Macdonell edition must be confirmed per jurisdiction. |
| L-9 | `role_of(uuid)` is callable by clients and reveals the coarse role of any user id (SECURITY.md). |
| L-10 | ~~Reordering resets review~~ **Resolved** (F-3). |
| L-11 | Linguistic validation limits are listed in LINGUISTIC_VALIDATION.md → "Remaining limitations" (8 items). |
| L-12 | Plain service-role REST writes to reviewable tables are rejected until Stage 02 provides a way to set `app.change_reason` in the same transaction. Nothing in the app does such writes yet. |

## Open questions for the owner

| ID | Question |
| --- | --- |
| Q-1 | ~~Matveev reference~~ **Resolved** (removed, decision 1). |
| Q-2 | Who will be the human linguistic reviewer? (TBD, decision 3.) Until then, no content can be verified. |
| Q-3 | ~~Translations policy~~ **Resolved** (decision 7). |
| Q-4 | ~~Hosting~~ **Resolved:** Vercel + Supabase (decision 5). |
| Q-5 | ~~Secret scanning blocking~~ **Resolved:** blocking (decision 6). |
| Q-6 | ~~Stage 01 scope~~ **Resolved:** Devanagari Academy. |
| Q-7 | ~~Reordering exemption~~ **Resolved** (F-3). |
| Q-8 | ~~CSP milestones~~ **Resolved** (F-5). |
| Q-9 | Should the order exception stay on glyphs and text passages too (D-13)? |
| Q-10 | Is the full-history independence rule (D-14) acceptable, or should only edits since the last verification count? |
