# Data Model

> **Stage 00 / 00.1:** the schema is designed and tested on a local PostgreSQL 16. **No cloud Supabase project exists** and none is connected. The app uses the in-memory mock backend. Hosting target: Vercel + Supabase (owner decision).

## Sources of truth

| Artifact | Location |
| --- | --- |
| Schema | `supabase/migrations/20261215000000_init_schema.sql` |
| Review integrity, role protection, revision history (triggers) | `supabase/migrations/20261215000100_review_integrity.sql` |
| Privileges and RLS | `supabase/migrations/20261215000200_rls_policies.sql` |
| Server-verification ban, attribution, order exception, extended history | `supabase/migrations/20261215000300_review_attribution.sql` |
| Database security tests | `supabase/tests/rls_test.sql` (+ `supabase_stubs.sql`), run by `scripts/verify-migrations.sh` |
| TypeScript models | `src/modules/data/models.ts` |
| Provenance model (TS) | `src/modules/content/provenance.ts`, `src/modules/content/sources.ts` |

These migrations have never been applied to any database except throwaway test databases. Migrations 000000–000200 were revised in place during Stage 00.1 (OPEN_ISSUES D-9). **From 000300 on, migrations are append-only.**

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
| 4 | Reviewer ≠ author, ≠ last editor, and **≠ anyone who ever created or edited the row** (full history, `content_editors()`). A NULL `last_edited_by` proves nothing. | CHECK (author) + trigger |
| 5 | `reviewed_by` must hold the reviewer or admin role | trigger |
| 6 | All content (client or server) is created unverified and unpublished | trigger |
| 7 | **Only a human reviewer in their own authenticated session** can verify, reject or publish. The server (`service_role`, migrations, AI pipelines) never can, including "on behalf of" a reviewer or with a forged JWT subject. The server may only make negative decisions: unpublish, or move to `unverified`/`in_review`. | RLS + trigger |
| 8 | `reviewed_by` = session user and `reviewed_at` = now(). There is no way to pass an arbitrary reviewer id. | trigger |
| 9 | **Any content change** → revision + 1, status → `unverified`, reviewer cleared, unpublished. This applies to server edits and to "edit + verify" in one statement. | trigger |
| 10 | **Order exception:** a change of `order_index` alone keeps status, reviewer, review time, revision and publication, and is logged as an `order` change. `order_index` plus any other field, or `course_id`, counts as a content change. Applies to every table with `order_index` (lessons, glyphs, text passages). | trigger |
| 11 | `ai_generations` output is immutable | column privileges + trigger |
| 12 | Every write is recorded in `content_revisions` with: revision, status, snapshot, `changed_by` (human actor or NULL), `initiator_type` (`user` / `server_on_behalf` / `system`), `change_kind` (`create` / `content` / `order` / `review` / `publication` / `metadata`), `changed_fields`, `reason`, `details` (order from → to). History is append-only. View: `curriculum_order_history`. | trigger |
| 13 | Server writes must give a reason (`app.change_reason`); otherwise they are rejected | trigger |
| 14 | `authored_by` can be corrected only by a system operation, and that counts as a content change | trigger |
| 15 | AI cross-checks are stored separately and never change status | schema design |

### Server-side writes (owner decision 2)

| Mode | How | `last_edited_by` / `changed_by` | `initiator_type` |
| --- | --- | --- | --- |
| Client | user JWT, role `authenticated` | `auth.uid()` | `user` |
| Server on behalf of a user | `service_role` + `set_config('app.on_behalf_of', <uuid>, true)` | that user | `server_on_behalf` |
| System (import, migration, maintenance) | `service_role` / owner, no `app.on_behalf_of` | NULL | `system` |

All server modes require `set_config('app.change_reason', '<why>', true)`. `app.on_behalf_of` is ignored for client sessions, so it cannot be used for impersonation. The caller is identified by `invoker_role()`, which reads the `role` setting that PostgREST/Supabase set with `SET ROLE`. Unlike `current_user`, this stays correct inside `SECURITY DEFINER` functions (verified on PostgreSQL 16).

## Privileges and RLS

Supabase grants broad default privileges. The RLS migration **revokes all** privileges from `anon` and `authenticated` and grants back only what is needed, column by column where it matters.

| Actor | Read | Write |
| --- | --- | --- |
| `anon` | courses, sources, texts, **published and verified** lessons, **verified** glyphs, vocabulary and passages | nothing |
| learner | the above + own profile, own progress, own XP, own AI generations | own profile (`display_name`, `ui_locale`, `preferred_script` only), own progress |
| reviewer / admin | + drafts of all reviewable content, all AI generations, cross-checks, revision history | reviewable content (subject to rules 4–9); review columns of AI generations |
| `service_role` (server only) | everything (bypasses RLS) | content edits (always resetting review), negative review decisions, roles. **Never verification or publication.** Role changes happen only here. |

### Profiles and roles (A-001)

- **Investigation.** The Stage 00 policy `profiles_update_own` ran a subquery on `public.profiles` inside its own `WITH CHECK`. Stage 00 tests did not show infinite recursion, because the subquery is governed only by the SELECT policy. Still, self-referencing policies are fragile and easy to break with later edits.
- **Fix.**
  1. No policy on `profiles` queries `profiles`. Role lookups use the `SECURITY DEFINER` helpers `role_of()` and `current_app_role()`. A test asserts this using `pg_policies`.
  2. The **column privileges** for `authenticated` exclude `role` (and `id` on update). Any attempt fails with `42501`.
  3. **Defence in depth:** the trigger `guard_profile` rejects any client-side role change even if a future migration grants the column by mistake. This is tested by granting the column temporarily.
  4. Role changes are server-only (`service_role`). Admins do not change roles from a browser session either.

### Function privileges (SEC-021, SEC-022)

- Clients (`public`, `anon`, `authenticated`) cannot execute internal functions (`content_editors`, `role_of`, `is_privileged`, `invoker_role`, `current_actor`, `current_initiator`, trigger functions). Editor UUIDs are therefore not disclosed. Only `current_app_role()` (the caller's own role) stays callable. New functions get no client EXECUTE by default.
- `review_guard` and `guard_profile` run as `SECURITY DEFINER`, so they keep working without client EXECUTE rights. `invoker_role()` reads `current_setting('role')`, which still reports the caller's role inside a definer function.
- `content_editors()` treats revisions with `change_kind IS NULL` (written before Stage 00.1 attribution) as content edits, so legacy editors cannot review their own work. New revisions must carry `change_kind` and `initiator_type` (CHECK constraint, `NOT VALID` so legacy rows remain).

### Learning events (A01-009)

Migration `20261216000000_learning_events.sql`.

| Table | Purpose | Client access |
| --- | --- | --- |
| `learning_events` | Every accepted event, keyed by (user_id, event_id); `outcome` = applied or stale | read own |
| `learner_symbols` | learned / not learned, last writer by (occurred_at, event_id) | read own |
| `learner_lessons` | durable lesson completion evidence (first passing attempt) | read own |
| `learner_quiz_attempts` | quiz attempts with CHECKs (correct ≤ total, score, 10 questions for lessons) | read own |
| `learner_symbol_stats` | mistakes, writing practice, flashcard box and reviews | read own |

- The only write path is `record_learning_event(event_id, kind, epoch, occurred_at, payload)` (SECURITY DEFINER, `authenticated` only). It validates the payload and the timestamp (A01-008), takes a row lock on the learner's profile, and returns `applied`, `duplicate` or `stale`. Reusing an event id with different content raises 23505.
- `profiles.progress_epoch` (not writable by clients) is incremented by a `progress_reset` event. Events from an older epoch are recorded as `stale` and not applied, so an offline device cannot bring back reset progress.
- Flashcard boxes depend on order; they are applied in server arrival order (serialized per learner). Learned / not learned is order-independent (last writer by `occurred_at`).
- Deleting the account (`auth.users`) cascades to all learning data.
- Progress remains self-reported learning data, not evidence for certificates, rankings or rewards. No XP is written.

## Tests (`npm run db:verify`)

The tests run on plain PostgreSQL 16 with stubs for Supabase's `auth.uid()`, `anon`, `authenticated` and `service_role`, and with Supabase-like default privileges. There are 154 checks: a fresh install with 108 checks — fixtures (1), A-001 (21), A-002 (48), server attribution SRV (12), curriculum order ORD (10), A-006 (5), SEC-021 (10), SEC-022 (1) — learning events (39, LEV-01…32), a concurrency check (1, LEV-C1: 20 parallel sessions submit one event, exactly one applies) and an upgrade path (6, UPG-01…06) that applies the migrations up to `000200`, creates legacy revisions without `change_kind`, then applies the rest. They cover legitimate updates, escalation attempts, cross-user access, forged reviewer identity, self-review, editing verified content, publication rules, AI output immutability and revision history. They are run in CI by the `db-migrations` job.

Limitation: this is not a real Supabase instance. The tests must be re-run against the real project in Stage 02 (OPEN_ISSUES).

## Supabase integration limitations (to resolve in Stage 02)

1. **Not tested on real Supabase.** The tests use stubs for `auth.uid()`, `anon`, `authenticated` and `service_role`, with Supabase-like default privileges. They must be re-run against the real project.
2. **JWT claim source.** The stub reads `request.jwt.claim.sub`. Current Supabase reads the `sub` claim from its own JWT settings, so the real `auth.uid()` must be confirmed to behave the same way.
3. **Role detection.** `invoker_role()` assumes PostgREST switches roles with `SET ROLE`. This must be confirmed for every real path: PostgREST, Edge Functions, direct connections and the Supabase dashboard SQL editor (which runs as `postgres` and is treated as "system").
4. **Setting `app.change_reason` / `app.on_behalf_of`.** These must be set in the **same transaction** as the write. supabase-js REST calls cannot do that directly. Stage 02 needs either server-side RPC functions that set them and perform the write, or a direct Postgres connection from server code. Until then, plain service-role REST writes to reviewable tables are rejected (no reason).
5. **Trust boundary.** These rules protect against the API roles (`anon`, `authenticated`, `service_role`). The database owner or superuser (direct SQL access, dashboard) can disable triggers or change data. Organisational controls, such as restricted dashboard access and audit logging, are needed for that.
6. **Reviewer appointment.** Granting the `reviewer` role is a server-only operation. There is no UI or audited workflow for it yet.

## Integration plan (Stage 02)

1. The owner creates a Supabase project (free tier) after authorization.
2. Apply the migrations with the Supabase CLI. Re-run the security tests against it and resolve the limitations above.
3. Implement `SupabaseBackend` (`DataBackend`): anon key + user JWT in the browser, service role only on the server.
4. Generate DB types and reconcile them with `models.ts`.
