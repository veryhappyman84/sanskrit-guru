# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased] — Stage 02: authentication and persistence (in progress)

### Added
- Progress version 2 with durable lesson-completion evidence; version-1 documents and export files are upgraded (A01-007).
- One timestamp policy (`checkTimestamp`, 5-minute clock skew) for load, import, replace and the server (A01-008).
- Migration `20261216000000_learning_events.sql`: idempotent learning events, read-only projections with RLS, progress epoch for resets, `record_learning_event()` as the only write path (A01-009).
- Explanation of ॐ, ओं and oṃ on the ॐ page, marked as linguistically unreviewed.
- `docs/BRANCH_PROTECTION.md` (owner steps; settings could not be changed from this environment).

### Fixed
- A repeated lesson quiz after a reload could be ignored as a duplicate (quiz ids are now random per attempt).

## Stage 01.1: audit remediation (merged in PR #2)

### Security
- SEC-021: migration `20261215000400_sec021_sec022.sql` revokes client EXECUTE on internal functions (`content_editors`, `role_of`, `is_privileged`, `current_actor`, trigger functions…); guard triggers run as SECURITY DEFINER; only `current_app_role()` stays client-callable.
- SEC-022: legacy revisions with `change_kind IS NULL` count as content edits for reviewer independence; new revisions must carry `change_kind` and `initiator_type`. Upgrade test path in `scripts/verify-migrations.sh` (UPG-01…06).

### Added
- Progress export and import (local JSON, `formatVersion` 1) with strict validation, preview and explicit confirmation (A01-004).
- Playwright WebKit project with an iPhone 13 profile and CI job `e2e-webkit` (A01-003).
- Exhaustive exercise audit test over the full dataset and 25 seeds (A01-002).
- `docs/LINGUISTIC_REVIEW_CHECKLIST.md` (A01-006).

### Fixed
- Progress integrity (A01-001): impossible or malformed quiz results are rejected, duplicates ignored, invalid stored results dropped with a notice.
- Exercise ambiguities (A01-002): ॐ in IAST→sign, conjunct/consonant and vowel-sign/vowel classification, semivowel/sibilant place overlaps, answer-revealing option ids, marks without the dotted circle, digits mixed with letters.
- README no longer claims the foundation tag exists (A01-005).

## Stage 01: Devanagari Academy

### Added
- Devanagari dataset: 88 symbols (14 vowels, 33 consonants by traditional group, 13 vowel signs, 6 special signs, 10 digits, 12 conjuncts) with stable ids, Unicode, IAST, articulation data, en/ru texts and provenance.
- Alphabet explorer with the 5×5 varga table, and 88 symbol pages (syllable tables, components, words from the reference list).
- 13-lesson path with deterministic 10-question quizzes (pass at 80 %), free practice with 6 exercise types, flashcards (Leitner boxes).
- Writing studio: touch, mouse and stylus; undo, redo, clear, replay; illustrative tracing guide; keyboard shortcuts.
- Local, versioned progress (learned signs, lessons, quiz results, mistakes, flashcards, writing practice) with migration, validation and reset.
- Global Devanagari/IAST switch; English and Russian UI.
- Content-status labels and page; development-preview banner.
- "Sacred Futurism" design: night navy, antique gold, ivory, yantra geometry; bottom navigation on phones.
- Self-hosted fonts: Noto Sans Devanagari, plus Noto Sans for IAST and Cyrillic (D-16).
- Tests: unit and component (Vitest), E2E desktop and mobile (Playwright `mobile` project), font-coverage and contrast checks in CI.
- Screenshots: `docs/screenshots/stage-01/` (44 images). Docs: DEVANAGARI_ACADEMY.md, FONTS.md.

### Fixed
- zod JIT probe violated the enforced CSP in the browser (`jitless` mode).

### Not done in this environment
- Tag `v0.1.0-foundation` could not be pushed (proxy 403); see OPEN_ISSUES B-1.

## Stage 00.1: final conditions

### Security
- Migration `20261215000300_review_attribution.sql`. Only a human reviewer in their own session can verify, reject or publish; the server and AI pipelines never can (negative tests for impersonation via reviewer id, on-behalf and forged JWT subject).
- Server-side edits are attributed (`server_on_behalf` / `system`) and require a reason. `last_edited_by` is NULL without a trusted user. Independence is checked against the full edit history (`content_editors()`), closing the "system edit clears last editor" bypass.
- `invoker_role()`: caller detection that stays correct inside `SECURITY DEFINER` functions.

### Changed
- Changing only `order_index` no longer resets verification. It is logged as an `order` change and visible in `curriculum_order_history`.
- `content_revisions` gained `change_kind`, `initiator_type`, `changed_fields`, `reason` and `details`.
- Database security tests: 66 → 97 checks.

## Stage 00.1: Audit remediation

### Security
- **A-001:** Removed the self-referencing `profiles` update policy. Role lookups go through `SECURITY DEFINER` helpers. Clients can no longer set or change `role` (column-level privileges + `guard_profile` trigger as defence in depth). Role changes are server-only.
- **A-002:** Unified review and provenance columns on `lessons`, `glyphs`, `vocabulary` and `text_passages`. New `review_guard` trigger: clients create only unverified content; only reviewers verify or publish; reviewer identity and time are set by the database; no self-review (author or last editor); any content edit bumps the revision and resets verification and publication; `ai_generations` output is immutable.
- Privileges reset to deny-by-default (`REVOKE ALL` + minimal, column-level `GRANT`s), matching Supabase defaults.
- **A-004:** Enforced baseline Content-Security-Policy and a strict `Content-Security-Policy-Report-Only` target. Strict nonce enforcement is a mandatory Stage 02 milestone.

### Added
- **A-003:** `devanagariToIastDetailed` / `iastToDevanagariDetailed` with issue codes, severities and a `reversible` flag. Options for digits. Diaeresis for a+i / a+u hiatus. ISO 15919 `r̥`/`l̥` input. Reporting of nukta, Vedic marks, orphan signs, ZWJ/ZWNJ, aspirate-cluster ambiguity and ॐ.
- **A-005:** Reference dataset (`src/modules/sanskrit/reference/`) with 17 AI-generated word entries and 7 developer fixtures. No human-reviewed entries yet.
- **A-006:** `MaterialProvenance` model (origin, contributors, sources, license, review, AI cross-checks, revisions) with zod validation. Source registry with the six owner-approved references. SQL tables `content_sources`, `ai_cross_checks` and `content_revisions` (append-only).
- Database security test suite: 66 checks, run by `npm run db:verify` and the CI `db-migrations` job.
- Docs: TRANSLITERATION.md, LINGUISTIC_VALIDATION.md.

### Changed
- Matveev removed from the bibliography. References updated per owner decisions.
- AI gateway output now carries `MaterialProvenance`.
- Migrations restructured into schema, review integrity, and RLS (revised in place before first application; see OPEN_ISSUES D-9).
- OPEN_ISSUES, ACCEPTANCE_CRITERIA, DATA_MODEL, SECURITY, CURRICULUM, AI_GATEWAY, ARCHITECTURE, ROADMAP, README and AGENTS updated.

## Stage 00: Foundation

### Added
- Next.js 16.5.1 (App Router, Cache Components) + React 19 + TypeScript 5.9 (strict) + Tailwind CSS 4. Node 24 LTS pinned.
- Localized app shell for English and Russian, with `Accept-Language` redirect via `proxy.ts`.
- Devanagari ⇄ IAST transliteration and a script preview component.
- AI gateway: mock provider implemented; Ollama, OpenAI and Anthropic as interfaces only. Paid calls blocked by default.
- Data layer: models, repository contracts, in-memory mock backend.
- Supabase/PostgreSQL schema and RLS migrations with a verification script.
- `GET /api/health`, environment validation, `.env.example`, security headers.
- Vitest, Playwright, GitHub Actions CI (quality, e2e, db-migrations, secrets-scan).
- Documentation set.
