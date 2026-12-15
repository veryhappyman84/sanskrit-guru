# Data Model

> **Stage 00 / 00.1:** the schema is designed and tested on a local PostgreSQL 16. **No cloud Supabase project exists** and none is connected. The app uses the in-memory mock backend. Hosting target: Vercel + Supabase (owner decision).

## Sources of truth

| Artifact | Location |
| --- | --- |
| Schema | `supabase/migrations/20261215000000_init_schema.sql` |
| Review integrity, role protection, revision history (triggers) | `supabase/migrations/20261215000100_review_integrity.sql` |
| Privileges and RLS | `supabase/migrations/20261215000200_rls_policies.sql` |
| Database security tests | `supabase/tests/rls_test.sql` (+ `supabase_stubs.sql`), run by `scripts/verify-migrations.sh` |
| TypeScript models | `src/modules/data/models.ts` |
| Provenance model (TS) | `src/modules/content/provenance.ts`, `src/modules/content/sources.ts` |

These migrations have never been applied to any database except throwaway test databases. They were revised in place during Stage 00.1. After the first real application they become append-only.

## Entities

| Table | Purpose |
| --- | --- |
| `profiles` | One row per auth user: `display_name`, `ui_locale`, `preferred_script`, `role` (learner / reviewer / admin) |
| `content_sources` | Registry of works that material comes from or cites (authors, title, edition, year, license, `bibliography_confirmed`) |
| `courses` | Level groupings |
| `lessons` | Lessons (reviewable, publishable) |
| `glyphs` | Devanagari alphabet reference (reviewable) |
| `vocabulary` | Lexicon (reviewable) |
| `texts` | Library works. They must reference a source and carry an open or public-domain license. |
| `text_passages` | Verses and passages (reviewable), with optional `translation_source_id` |
| `lesson_progress`, `xp_events` | Learner data |
| `ai_generations` | AI output audit log and review queue. Output is immutable. |
| `ai_cross_checks` | AI cross-validation results. Never human verification. |
| `content_revisions` | Append-only revision history of all reviewable content |

## Review and provenance columns (A-002, A-006)

`lessons`, `glyphs`, `vocabulary` and `text_passages` share these columns:

| Column | Meaning |
| --- | --- |
| `origin` | `project_original` / `public_domain` / `licensed` / `ai_generated` |
| `source_id` | `content_sources` row. Required for `public_domain` and `licensed` material. |
| `authored_by`, `last_edited_by` | Set by the database to the calling user. Clients cannot forge them. |
| `revision` | Starts at 1, and the database adds 1 on every content change. It cannot be set manually. |
| `validation_status` | `unverified` / `in_review` / `verified` / `rejected` |
| `reviewed_by`, `reviewed_at` | Required if and only if the status is `verified` or `rejected`. Set by the database for client reviewers. |
| `review_note` | Free text |
| `published` (lessons) | Allowed only when the status is `verified` |

`ai_generations` has the review columns but no authorship. Its content cannot change at all.

## Integrity rules

| # | Rule | Enforced by |
| --- | --- | --- |
| 1 | `verified`/`rejected` ⇔ `reviewed_by` and `reviewed_at` are present | CHECK |
| 2 | `published` ⇒ `verified` | CHECK |
| 3 | public-domain or licensed ⇒ `source_id` is present | CHECK |
| 4 | Reviewer ≠ author and ≠ last editor | CHECK (author) + trigger (author, last editor) |
| 5 | `reviewed_by` must hold the reviewer or admin role (server writes included) | trigger |
| 6 | Clients create content only as unverified and unpublished | trigger |
| 7 | Only reviewers and admins change status or publication | RLS + trigger |
| 8 | For client reviewers, `reviewed_by` = caller and `reviewed_at` = now(). Forged values are overwritten. | trigger |
| 9 | **Any content change** → revision + 1, status → `unverified`, reviewer cleared, unpublished. This also applies to server edits and to "edit + verify" in one statement. | trigger |
| 10 | `ai_generations` output is immutable | column privileges + trigger |
| 11 | Every insert and update is snapshotted in `content_revisions` (actor, revision, status). History is append-only. | trigger |
| 12 | AI cross-checks are stored separately and never change status | schema design |

## Privileges and RLS

Supabase grants broad default privileges. The RLS migration **revokes all** privileges from `anon` and `authenticated` and grants back only what is needed, column by column where it matters.

| Actor | Read | Write |
| --- | --- | --- |
| `anon` | courses, sources, texts, **published and verified** lessons, **verified** glyphs, vocabulary and passages | nothing |
| learner | the above + own profile, own progress, own XP, own AI generations | own profile (`display_name`, `ui_locale`, `preferred_script` only), own progress |
| reviewer / admin | + drafts of all reviewable content, all AI generations, cross-checks, revision history | reviewable content (subject to rules 4–9); review columns of AI generations |
| `service_role` (server only) | everything (bypasses RLS) | everything, still subject to CHECKs and integrity triggers. **Role changes happen only here.** |

### Profiles and roles (A-001)

- **Investigation.** The Stage 00 policy `profiles_update_own` ran a subquery on `public.profiles` inside its own `WITH CHECK`. Stage 00 tests did not show infinite recursion, because the subquery is governed only by the SELECT policy. Still, self-referencing policies are fragile and easy to break with later edits.
- **Fix.**
  1. No policy on `profiles` queries `profiles`. Role lookups use the `SECURITY DEFINER` helpers `role_of()` and `current_app_role()`. A test asserts this using `pg_policies`.
  2. The **column privileges** for `authenticated` exclude `role` (and `id` on update). Any attempt fails with `42501`.
  3. **Defence in depth:** the trigger `guard_profile` rejects any client-side role change even if a future migration grants the column by mistake. This is tested by granting the column temporarily.
  4. Role changes are server-only (`service_role`). Admins do not change roles from a browser session either.

## Tests (`npm run db:verify`)

The tests run on plain PostgreSQL 16 with stubs for Supabase's `auth.uid()`, `anon`, `authenticated` and `service_role`, and with Supabase-like default privileges. There are 66 checks: A-001 (21), A-002 (40), A-006 (5). They cover legitimate updates, escalation attempts, cross-user access, forged reviewer identity, self-review, editing verified content, publication rules, AI output immutability and revision history. They are run in CI by the `db-migrations` job.

Limitation: this is not a real Supabase instance. The tests must be re-run against the real project in Stage 02 (OPEN_ISSUES).

## Integration plan (Stage 02)

1. The owner creates a Supabase project (free tier) after authorization.
2. Apply the migrations with the Supabase CLI. Re-run the security tests against it.
3. Implement `SupabaseBackend` (`DataBackend`): anon key + user JWT in the browser, service role only on the server.
4. Generate DB types and reconcile them with `models.ts`.
