# Supabase development environment

This file describes the infrastructure **without any secret values**. Secrets are never written to the repository, logs, issues or chat.

## Project

| Item | Value |
| --- | --- |
| Project | "Sanskrit Guru AI", Supabase **Free** plan (owner-created). Development only; no production project exists. |
| Plan changes | Not allowed without owner authorization. No paid add-ons, no custom SMTP. |
| Data | Synthetic test accounts only. |

## Secrets

Stored only in the GitHub Environment **`supabase-development`** (Settings → Environments). The environment's deployment branch policy allows **main only**.

| Secret | Content | Used by |
| --- | --- | --- |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` | API checks, future cloud tests |
| `SUPABASE_PROJECT_REF` | the 20-letter project ref | consistency checks |
| `SUPABASE_ANON_KEY` | publishable key (`sb_publishable_…`) or legacy anon JWT | API checks; later the browser client |
| `SUPABASE_SERVICE_ROLE_KEY` | secret key (`sb_secret_…`) or legacy service_role JWT | CI only (Admin API for synthetic accounts). **Never** in the browser or the app bundle. |
| `SUPABASE_DB_URL` | Session Pooler URI: `postgresql://postgres.<ref>:<password>@<region>.pooler.supabase.com:5432/postgres` | migrations and database tests |

The Session Pooler (port 5432) is required: the database tests use `SET ROLE` and multi-statement sessions, which the Transaction Pooler (port 6543) does not support.

## Workflow "Supabase cloud (development)"

File: `.github/workflows/supabase-cloud.yml`. Runs **only** when started by hand (Actions → "Supabase cloud (development)" → Run workflow → branch `main`).

| Task | What it does | Changes the project? |
| --- | --- | --- |
| `check` | `scripts/cloud/check-api.mjs`: URL ↔ project ref, key kinds (publishable/secret or legacy JWT role and ref), TLS, Auth API health and settings, PostgREST, anon cannot read `profiles`, Admin API rejects the anon key and accepts the service key. `scripts/cloud/db.sh check`: Session Pooler shape, user ↔ ref, TLS required and in use, not superuser, Supabase roles, `auth.uid()`, `SET ROLE authenticated`. | No |
| `migrations-status` | Applied (from `supabase_migrations.schema_migrations`) vs. pending migration files; refuses to continue on drift (project tables without recorded migrations). | No |
| `migrations-verify` | In one transaction that is **always rolled back**: apply the pending migrations, then run `supabase/tests/rls_test.sql` (fixtures included). Proves compatibility with the real Supabase roles, `auth.uid()` and grants. | No |
| `migrations-apply` | Runs `verify` first, then applies each pending migration in its own transaction and records it. Requires the confirmation text `apply-pending-migrations`. Never resets or drops. | Yes (only new migrations) |

Security properties:

- `workflow_dispatch` only; no `push`, `pull_request` or `pull_request_target` trigger, so unmerged code never runs with the secrets.
- The job refuses any ref other than `main`, in addition to the environment's branch policy.
- `permissions: contents: read`; `persist-credentials: false`; actions pinned to commit SHAs; no `npm install` (Node built-ins and `psql` only).
- `concurrency: supabase-development`, not cancelled half-way.
- Workflow inputs reach the scripts as environment variables, not interpolated into shell code.
- The scripts print no secret and nothing derived from one; libpq errors are reduced to categories (they contain host and user names).
- Applied migration files are never edited; changes go into new migration files.

## Consequence for Stage 02

Only code on `main` can reach the project. Cloud verification of new migrations or new test scripts (for example `learning_events`, Auth tests) therefore needs them on `main` first, through a reviewed pull request approved by the owner.

## Known limitations

- TLS to the database uses `sslmode=require` (encrypted, server certificate not pinned to Supabase's CA). HTTPS calls to the APIs verify certificates normally.
- Email confirmation and password reset are tested through the Admin API (`generateLink`) on synthetic accounts; no SMTP is configured (owner decision).
