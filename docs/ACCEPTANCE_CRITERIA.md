# Acceptance Criteria — Stage 00

Status values: ✅ met (with evidence) · ⏳ pending (depends on CI or a reviewer) · ❌ not met.
The status column is filled in by the stage report and the reviewer. **It does not claim results that were not observed.**

| # | Criterion | How it is verified |
| --- | --- | --- |
| 1 | Application builds | `npm run build` exits 0 (locally and in the CI `quality` job) |
| 2 | Lint passes | `npm run lint` exits 0 with `--max-warnings=0` |
| 3 | Type checking passes | `npm run typecheck` exits 0 |
| 4 | Unit tests pass | `npm test`: all Vitest tests pass |
| 5 | Basic E2E smoke tests pass | `npm run test:e2e`: all Playwright tests pass (CI `e2e` job) |
| 6 | CI pipeline configured | `.github/workflows/ci.yml` runs on the PR, and all jobs are green |
| 7 | Documentation complete | README, AGENTS, CHANGELOG and the 9 files in `docs/` exist and describe the current state |
| 8 | No exposed secrets | No credentials in the tree, `.env.example` has no values, the gitleaks job passes |
| 9 | PR created for review | A PR from `stage-00-foundation` to `main` is open and **not merged** |

## Functional checks covered by tests

- `/` redirects to `/en` or `/ru` according to `Accept-Language`.
- `/en` and `/ru` render the shell with the correct `<html lang>` and translated text. The language switch works.
- The script preview toggles between Devanagari and IAST.
- `GET /api/health` returns 200 with `status: ok`, `no-store`, and no secret-like fields.
- Security headers are present. `X-Powered-By` is absent.
- Paid AI providers are blocked by default. Stage 00 adapters make no network calls.
- AI output carries `ai_generated` / `unverified` provenance.
- Transliteration reference pairs convert both ways and round-trip.
- en/ru dictionaries have identical keys.
- SQL migrations apply on PostgreSQL 16, and the RLS assertions pass (CI `db-migrations` job).

## Out of scope for Stage 00

Real AI calls, a cloud Supabase project, authentication, lessons, voice, gamification and the library.
