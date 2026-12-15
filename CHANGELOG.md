# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased] — Stage 00.1: final conditions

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
