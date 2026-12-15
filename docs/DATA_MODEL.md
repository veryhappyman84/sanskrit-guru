# Data Model

> **Stage 00:** the schema is designed and verified on a local PostgreSQL 16, but **no cloud Supabase project exists** and none is connected. The app uses the in-memory mock backend.

## Sources of truth

| Artifact | Location |
| --- | --- |
| SQL schema | `supabase/migrations/20261215000000_init_schema.sql` |
| RLS policies | `supabase/migrations/20261215000100_rls_policies.sql` |
| TypeScript domain models | `src/modules/data/models.ts` |
| Repository contracts | `src/modules/data/repositories.ts` |
| Mock backend | `src/modules/data/mock-backend.ts` |
| Migration and RLS verification | `scripts/verify-migrations.sh`, `supabase/tests/*` |

SQL uses snake_case and TypeScript uses camelCase. The future Supabase adapter will map between them.

## Entities

| Table | Purpose | Key fields |
| --- | --- | --- |
| `profiles` | One row per auth user | `ui_locale`, `preferred_script`, `role` (learner/reviewer/admin) |
| `courses` | Level groupings | `slug`, `level`, `order_index`, `title` (jsonb en/ru) |
| `lessons` | Lessons in a course | `body` (jsonb blocks), `source`, `validation_status`, `reviewed_by/at`, `published` |
| `glyphs` | Devanagari alphabet reference | `devanagari`, `iast`, `category` |
| `vocabulary` | Lexicon | `lemma_devanagari`, `lemma_iast`, `gloss` (en/ru), provenance |
| `texts` | Library works | `license_note` (required) |
| `text_passages` | Verses and passages | `ref`, `devanagari`, `iast`, `translation`, `validation_status` |
| `lesson_progress` | Per user × lesson | `state`, `score` (0–100) |
| `xp_events` | Gamification ledger | `amount > 0`, `reason` |
| `ai_generations` | AI output audit log and review queue | `provider`, `model`, `purpose`, `output`, `validation_status` |

## Integrity rules (enforced in SQL)

- Localized titles must contain both `en` and `ru`.
- `lessons_publish_requires_verified`: a lesson cannot be published unless it is `verified`.
- `lessons_ai_review_recorded`: a verified AI-generated lesson must record `reviewed_by` and `reviewed_at`.
- `score` is between 0 and 100. XP `amount` is greater than 0.

The same rules are mirrored in TypeScript (`isPresentableAsVerified`, mock backend validation).

## Row Level Security

Default deny: RLS is enabled on every table.

| Actor | Can read | Can write |
| --- | --- | --- |
| `anon` | courses, glyphs, texts, **published** lessons, **verified** vocabulary/passages | nothing |
| learner (`authenticated`) | the above + own profile, own progress, own XP, own AI generations | own profile (not `role`), own progress |
| reviewer/admin | + all lessons (drafts), all AI generations, vocabulary | lessons, vocabulary, review status of AI generations |
| `service_role` (server only) | everything (bypasses RLS) | XP awards, AI generation inserts |

`public.current_app_role()` is `SECURITY DEFINER` with a fixed `search_path` to avoid recursive RLS lookups.

### Verified behaviours

`npm run db:verify` applies the migrations to a throwaway database (with stubs for Supabase's `auth.uid()`, `anon` and `authenticated`) and checks:
1. An unverified lesson cannot be published.
2. A verified AI lesson without a reviewer is rejected.
3. Anon sees only published lessons and no progress.
4. A learner cannot see another learner's progress or profile, or draft lessons.
5. A learner cannot escalate their role.
6. A learner cannot write progress for another user.
7. A reviewer sees draft lessons.

These run on plain PostgreSQL 16, not on a real Supabase instance. Supabase-specific behaviour (JWT claims, the real `auth` schema) must be re-verified once a project exists (see OPEN_ISSUES).

## Integration plan (Stage 02)

1. The owner creates a Supabase project (free tier) and approves it.
2. Apply the migrations with the Supabase CLI.
3. Implement `SupabaseBackend` implementing `DataBackend`. Learner requests use the anon key and the user JWT. The service role is used only in server code.
4. Generate DB types and keep `models.ts` in sync.
5. Run the RLS tests against the real project.
