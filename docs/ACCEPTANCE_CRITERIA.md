# Acceptance Criteria — Stage 00 / 00.1

Status values: ✅ met (with evidence) · ⏳ pending (depends on CI or a reviewer) · ❌ not met.
Only observed results are recorded. CI evidence is added to the PR and the stage report.

## Stage 00 (foundation)

| # | Criterion | How it is verified |
| --- | --- | --- |
| 1 | Application builds | `npm run build` exits 0 (local and CI `quality`) |
| 2 | Lint passes | `npm run lint` exits 0, `--max-warnings=0` |
| 3 | Type checking passes | `npm run typecheck` exits 0 |
| 4 | Unit tests pass | `npm test`: all Vitest tests pass |
| 5 | E2E smoke tests pass | `npm run test:e2e`: all Playwright tests pass (CI `e2e`) |
| 6 | CI configured | All four jobs (`quality`, `e2e`, `db-migrations`, `secrets-scan`) green on the PR |
| 7 | Documentation complete | README, AGENTS, CHANGELOG and the docs in `docs/` describe the current state |
| 8 | No exposed secrets | No credentials in the tree; gitleaks job passes (blocking) |
| 9 | PR created, not merged | PR #1 open, not merged |

## Stage 00.1 (audit remediation)

| Id | Criterion | Evidence (tests) |
| --- | --- | --- |
| A-001 | No recursive or self-referencing profiles policy. Clients cannot set or change roles (column privileges + trigger). Legitimate profile updates work. Cross-user access is blocked. | `rls_test.sql` A001-01…19 (21 checks) |
| A-002 | Verification requires a reviewer identity and timestamp. Publication requires verification. Clients cannot verify or publish without the reviewer role. Reviewer identity cannot be forged. No self-review (author or last editor). Any edit to verified content resets it. AI output is immutable. The same rules apply to lessons, glyphs, vocabulary, text_passages and ai_generations. | `rls_test.sql` A002-01…40 (40 checks) |
| A-003 | Digits are bidirectional. Om behaviour is documented (lossy). NFC normalization is applied. Hiatus uses a diaeresis. Ambiguous and unsupported input is reported, not forced. Reversibility holds when reported. | `transliterate.test.ts` (55 tests incl. 3,000-case property test), TRANSLITERATION.md |
| A-004 | CSP strategy compatible with Next.js. Baseline enforced and tested (0 enforced violations, third-party script blocked). Strict policy Report-Only. Deferral reason, proposed policy and mandatory milestone documented. | `csp.test.ts` (6), `e2e/csp.spec.ts` (4), SECURITY.md |
| A-005 | Reference dataset with documented sources. Developer, AI-generated and human-reviewed entries separated. Nothing marked verified. | `dataset.test.ts` (8), `entries.json`, LINGUISTIC_VALIDATION.md |
| A-006 | Provenance model covers source, author, edition, license, review status and revision history, in TS and SQL. | `provenance.test.ts` (16), `rls_test.sql` A006-01…05, DATA_MODEL.md |

## Stage 00.1 final conditions (before merging PR #1)

| Condition | Evidence |
| --- | --- |
| `order_index`-only change keeps verification, reviewer, review time, revision and publication; logged separately; `course_id` and mixed changes reset | `rls_test.sql` ORD-01…10 |
| Server cannot verify, reject or publish, including on behalf of a reviewer, with a passed reviewer id, or with a forged JWT subject | `rls_test.sql` A002-05…16 |
| Server edits attributed (user / system), reason required, revision bump, reset; `last_edited_by` NULL without a trusted user; previous editors kept; no self-review bypass | `rls_test.sql` SRV-01…12 |
| Linguistic validation and Supabase integration limitations documented | LINGUISTIC_VALIDATION.md, DATA_MODEL.md |
| All checks re-run; final SHA and CI reported | stage report |

## Out of scope

Real AI calls, a cloud Supabase project, authentication, lessons, voice, gamification and the library.
