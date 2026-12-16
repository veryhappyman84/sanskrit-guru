# Open Issues

Deviations from the stage specifications, assumptions, limitations and unresolved questions.
Last updated: Stage 01.1 (audit remediation).

## Stage 02 — pre-sync audit findings (A01-007…A01-009)

| ID | Finding | Resolution | Evidence |
| --- | --- | --- | --- |
| A01-007 | The 100-result cap on quiz history conflicted with the rule "every completed lesson must be backed by a passing result": a learner with more than 100 quizzes could export a file that import then rejected. Separately, the quiz id was `<key>#<attempt>`, which repeats after a reload, so a later attempt could be ignored as a duplicate. | Progress version 2 stores durable completion evidence per lesson (`lessonEvidence`: first passing attempt, or `migrated_v1` when a version-1 document had already lost it), independent of the capped history. Version-1 documents and Stage 01.1 export files (formatVersion 1) are upgraded on load and import. Each quiz attempt gets a random event id (UUID), so replays of one attempt are ignored but every new attempt counts. | `progress.v2.test.ts` (11 tests, incl. 120-quiz scenario, 40-seed export→import property test, v1 migration); mutation check: the tests fail on the Stage 01.1 code |
| A01-008 | Timestamps were checked for the future on import only; local load accepted any valid ISO date. | One policy, `checkTimestamp()`: ISO 8601 with offset, not before 2026-01-01, not later than now + **5 minutes** (permitted clock skew). Applied on load (entries dropped, `repaired`), import (`future_timestamp` / `invalid_progress`), replace, and on the server in `record_learning_event` (same bounds). | `progress.v2.test.ts` (boundary at exactly +5 min, +5 min 1 s, before 2026, missing offset); LEV-19…21 |
| A01-009 | No durable server-side idempotency for learning events. | Migration `20261216000000_learning_events.sql`: events are stored under (user, client event id); `record_learning_event()` is the only write path; a replay returns `duplicate` and changes nothing; reuse of an id with different content is rejected; per-user row lock; progress epoch so stale devices cannot restore a reset. Tested on local PostgreSQL 16 (not yet on Supabase). | LEV-01…32 (39 checks) + LEV-C1 (20 concurrent replays → 1 applied) |

### Stage 02 blockers needing the owner

| ID | Item | Detail |
| --- | --- | --- |
| B02-1 | **Supabase development project** | Needs the owner's Supabase account. This session has no Supabase credentials, and its network proxy does not allow Supabase hosts. See the Stage 02 report for the exact steps. D02.1–D02.10 that need real Supabase are not started. |
| B02-2 | **Branch protection** | Repository settings cannot be changed from this environment (HTTP 403). Owner steps: [BRANCH_PROTECTION.md](BRANCH_PROTECTION.md). |

## Stage 01.1 — audit remediation

| ID | Finding | Resolution | Evidence |
| --- | --- | --- | --- |
| A01-001 | Progress integrity | Every quiz result is validated: `correct ≤ total`, score equals `round(correct/total·100)`, total 1–50, known exercise type, known lesson id with exactly 10 questions, ISO timestamp not in the future, mistakes consistent with wrong answers. Impossible results are rejected; a duplicate result id is ignored (no inflation). On load, invalid stored results are dropped and the user is told (`repaired`). A completed lesson must be backed by a passing result for import. **Local progress is not trusted evidence of achievement** (any user can edit browser storage), so future server-side XP or certificates must not trust it. | `progress.test.ts` (35), DEVANAGARI_ACADEMY.md |
| A01-002 | Exercise correctness | Audit of all six types. Fixed: (1) ॐ is no longer asked IAST→sign (oṃ is also ओं) and is not offered there as a distractor; (2) classification never offers "consonant" for a conjunct or "vowel" for a vowel sign; (3) group questions never offer a stop group with the same place as the semivowel or sibilant (य→palatal, र→retroflex, ल→dental, व→dental and labial, श/ष/स, ह→velar); (4) syllable-reading option ids no longer reveal the answer (`ok:`/`no:` → neutral `syl:`); (5) marks are shown on the dotted circle in sign↔IAST questions; (6) digits are compared only with digits. Script switching does not change quiz Devanagari (D-18). | `exercises.audit.test.ts`: every symbol × every applicable type × 25 seeds (over 4,000 questions) against an independent oracle (the transliterator), plus lesson-scoped pools; mutation checks confirmed the tests fail when a fix is removed. `QuizRunner.test.tsx` (IAST preference) |
| A01-003 | Safari / WebKit | New Playwright project `webkit` (WebKit engine, `iPhone 13` profile) with `e2e/academy.webkit.spec.ts` (15 tests): navigation, alphabet explorer, script switching, quiz completion, local progress persistence, Writing Studio (touch pointer, undo, redo, clear), responsive layout en/ru, font rendering and conjunct shaping, CSP (0 enforced violations), progress import. Runs in the CI job `e2e-webkit`. **Not run locally** (browser download blocked by the proxy). **No physical iPhone was tested.** | CI job `e2e-webkit` |
| A01-004 | Progress portability | Export to a local JSON file (`format: sanskrit-guru-progress`, `formatVersion: 1`); import with strict validation, size limit 512 KB, a preview (current vs file) and an explicit "Replace my progress" confirmation. Malformed, foreign, future-dated or incompatible files are rejected with a message; nothing is overwritten silently. No network requests (Blob download, File read). | `progress-transfer.test.ts` (20), `ProgressBackup.test.tsx` (7), `academy.spec.ts` backup test, `academy.webkit.spec.ts` import test |
| A01-005 | Documentation | README no longer claims the tag exists. OPEN_ISSUES, CHANGELOG, ACCEPTANCE_CRITERIA updated. | this file |
| A01-006 | Linguistic validation | All content stays labelled AI-generated / unreviewed. Checklist added: [LINGUISTIC_REVIEW_CHECKLIST.md](LINGUISTIC_REVIEW_CHECKLIST.md). No review has been performed; the reviewer is TBD. | checklist |

### Blockers and items needing the owner

| ID | Item | Detail |
| --- | --- | --- |
| B-1 | **Tag `v0.1.0-foundation`: deferred, not created** | Owner decision (Stage 01.1): defer creation; do not bypass the HTTP 403 restriction. The tag does **not** exist on GitHub. When the owner creates it: `git tag -a v0.1.0-foundation bf34e1987db208465ecc713981d026912799608f -m "Stage 00 + 00.1 foundation" && git push origin v0.1.0-foundation`, or GitHub → Releases → "Draft a new release" with target `bf34e19`. |
| B-2 | Linguistic reviewer | TBD (owner decision). Until then nothing may be marked human-reviewed. |

### Security tasks SEC-021 to SEC-024 (original texts from the owner)

The earlier "assumed mapping" is withdrawn.

| ID | Task | Status |
| --- | --- | --- |
| SEC-021 | Restrict direct access to `content_editors()` to prevent unauthorized disclosure of editor UUIDs while preserving internal review-guard functionality. | **Resolved in Stage 01.1** — migration `20261215000400`: EXECUTE revoked from `public`, `anon`, `authenticated` on all internal functions; `review_guard` / `guard_profile` run as SECURITY DEFINER so the guard still works; only `current_app_role()` stays callable by clients; default privileges no longer grant EXECUTE to clients. Tests SEC021-01…10. |
| SEC-022 | Ensure historical revisions without `change_kind` cannot bypass reviewer independence checks. | **Resolved in Stage 01.1** — `content_editors()` counts rows with `change_kind IS NULL` as content edits; new rows must have `change_kind` and `initiator_type` (CHECK constraint, `NOT VALID` so legacy rows remain). Fresh-install test SEC022-01 and an upgrade test (UPG-01…06) that creates legacy NULL rows before the migration. |
| SEC-023 | Validate actor attribution, JWT identity, RPC permissions and role detection against real Supabase. | Stage 02 (needs the authorized Supabase project). |
| SEC-024 | Enforce strict CSP on authenticated pages before introducing real user data. | Stage 02. |

### Supabase integration requirements (separate IDs)

| ID | Requirement | Status |
| --- | --- | --- |
| SUPA-001 | Re-run all database security tests (now 114 checks) against the real Supabase project and resolve differences. | Stage 02 |
| SUPA-002 | Server-side RPC or direct-connection path that sets `app.change_reason` / `app.on_behalf_of` in the same transaction as each server write. | Stage 02 |
| SUPA-003 | Restrict and audit owner / dashboard access (trigger bypass) and an audited server-only workflow for appointing reviewers. | Stage 02 |

## Stage 01 — Devanagari Academy

### Deviations

| ID | Item | Detail |
| --- | --- | --- |
| D-16 | **Second font: Noto Sans** (approved by the owner) | Noto Sans Devanagari lacks the IAST dot letters (ṛ ṃ ḥ ṭ ṅ …) and Cyrillic. Noto Sans (same project, OFL 1.1, self-hosted) is loaded **only** for Latin, IAST and Cyrillic; Devanagari still comes only from Noto Sans Devanagari. Evidence: FONTS.md. |
| D-17 | Stable ids | Symbol ids (`c-ka`, `v-aa`, …) and lesson ids are permanent because local progress refers to them. |
| D-18 | Quiz Devanagari is never switched to IAST (approved) | The script switch does not affect quiz Devanagari, because the quizzes test reading. IAST→sign exercises keep their IAST prompts. |
| D-19 | Mobile tests: Chromium (Pixel 7) **and** WebKit (iPhone 13 profile) | Owner: Chromium alone is insufficient. WebKit coverage added in Stage 01.1 (A01-003), run in CI. Emulation only, not a physical device. |
| D-20 | Free-practice seed (approved) | Lesson quizzes are deterministic per lesson and attempt. Free-practice quizzes use a time-based key, so each session differs, but each generated quiz is still deterministic. |

### Findings fixed during Stage 01

| ID | Finding | Fix |
| --- | --- | --- |
| F01-1 | **CSP violation from zod.** zod 4 probes `new Function()` to enable its JIT. Once zod reached the client bundle (progress validation), the enforced CSP blocked it, which E2E reported as an enforced `script-src` violation (`eval`). | `z.config({ jitless: true })` in `src/modules/config/zod.ts`, imported before any schema. E2E now reports 0 enforced violations on all tested pages. |
| F01-2 | Writing studio crashed on the first stroke: pointer coordinates were read inside a deferred React state updater after `e.currentTarget` had been cleared. | Read coordinates before updating state. Covered by component and E2E tests. |
| F01-3 | Ctrl+Z after Redo did nothing: Redo became disabled and lost focus, so the key never reached the studio. | Shortcuts are handled on the window while the studio is open, except inside form controls. |
| F01-4 | On phones, Flashcards was not reachable (5-item bottom bar). | Link from the Practice page. |

### Limitations

| ID | Limitation |
| --- | --- |
| L-13 | **All Academy explanations are AI-generated and unreviewed.** The UI says so on every page. No pronunciation is verified, and there is no audio. |
| L-14 | Tracing guides are the font's own glyphs, labelled as illustrative. There is no authoritative stroke order and no handwriting assessment. |
| L-15 | Progress lives in one browser. Clearing site data deletes it unless the user exported a file (A01-004). Local progress is not trusted evidence of achievement. |
| L-16 | The candrabindu IAST mark (U+0310) is not in either font and falls back to a system font. |
| L-17 | The classification of ह (h) as glottal, "traditionally counted as kaṇṭhya", and similar descriptions need review by the linguist. |
| L-18 | Screenshots are taken in Chromium. E2E runs in Chromium and WebKit (CI). Real iOS/Android devices were not tested. |
| L-19 | In E2E, a tap that follows a synthetic touch gesture within milliseconds is not turned into a click by Chrome. The mobile test therefore checks real touch drawing and control taps separately. This is a test-tooling limitation, not observed with human input. |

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
