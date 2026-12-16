# Supabase development environment

This file describes the infrastructure **without any secret values**. Secrets are never written to the repository, logs, issues or chat.

## Project

| Item | Value |
| --- | --- |
| Project | "Sanskrit Guru AI", Supabase **Free** plan (owner-created). Development only; no production project exists. |
| Plan changes | Not allowed without owner authorization. No paid add-ons, no custom SMTP. |
| Data | Synthetic test accounts only (`…@example.com`). `migrations-apply` refuses to run if any other account exists. |

## Secrets

Stored only in the GitHub Environment **`supabase-development`** (Settings → Environments). Its deployment branch policy allows **main only**.

| Secret | Content | Used by |
| --- | --- | --- |
| `SUPABASE_URL` | exactly `https://<project-ref>.supabase.co` (no path, port, query or user info) | API and HTTP RLS checks |
| `SUPABASE_PROJECT_REF` | the 20-letter project ref | consistency checks |
| `SUPABASE_ANON_KEY` | publishable key (`sb_publishable_…`) or legacy anon JWT | API checks; later the browser client |
| `SUPABASE_SERVICE_ROLE_KEY` | secret key (`sb_secret_…`) or legacy service_role JWT | CI only (Admin API for synthetic accounts). **Never** in the browser or the app bundle. |
| `SUPABASE_DB_URL` | Session Pooler URI `postgresql://postgres.<ref>:<password>@<region>.pooler.supabase.com:5432/postgres` — no other parameters (optional `?sslmode=verify-full` only) | migrations, database tests |
| `SUPABASE_DB_CA_CERT` (recommended) | the Supabase **CA certificate** (PEM), see below. Not secret, but kept with the other settings so only main uses it. | TLS verification of the database connection |

### Adding the CA certificate (owner action, A02-001)

1. Supabase Dashboard → Project Settings → **Database** → **SSL Configuration** → **Download certificate** (`prod-ca-2021.crt`).
2. GitHub → repository Settings → Environments → `supabase-development` → **Add environment secret** → name `SUPABASE_DB_CA_CERT`, value: the whole file content, from `-----BEGIN CERTIFICATE-----` to `-----END CERTIFICATE-----`.

Without it, the workflow uses `sslrootcert=system` (the runner's trusted roots), still with `verify-full`. If the pooler's certificate is not signed by a public CA, the `check` task fails with "TLS: server certificate not trusted" and nothing else runs. Certificate checks are never disabled.

## Workflow "Supabase cloud (development)"

File: `.github/workflows/supabase-cloud.yml`. Runs **only** when started by hand (Actions → "Supabase cloud (development)" → Run workflow → branch `main`).

| Task | What it does | Changes the project? |
| --- | --- | --- |
| `check` | API (`check-api.mjs`) and database (`db.sh check`) connection checks | No |
| `migrations-status` | Integrity: every applied version has a file here and the same SHA-256; detects unknown versions, edited files, versions applied outside the workflow, out-of-order history and tables without recorded migrations (drift). Counts non-synthetic accounts. | No |
| `migrations-verify` | Status, then **one transaction that is always rolled back**: pending migrations + `supabase/tests/rls_test.sql` | No (proved, see below) |
| `migrations-apply` | Status (refuses on drift or non-synthetic accounts), verify, then each pending migration in its own transaction with its records. Confirmation text `apply-pending-migrations` required. Never drops or resets. | Yes, only new migrations |
| `rls-http` | Real Auth + PostgREST tests with two synthetic accounts (see A02-005); accounts deleted afterwards | Temporarily (test accounts), cleaned up and verified |

### Connection (A02-001)

`scripts/cloud/cloudlib.py conninfo` parses `SUPABASE_DB_URL` strictly: scheme, a single `*.pooler.supabase.com` host, port 5432, database `postgres`, user `postgres.<ref>`, a password, no fragment and **no URI parameters except `sslmode=verify-full`** (anything that could weaken TLS or redirect the connection — `sslmode=require`, `sslrootcert`, `host`, `options`, … — is refused). psql then gets a keyword connection string it builds itself: `sslmode=verify-full`, `sslrootcert=<CA or system>`, `sslsni=1`, `ssl_min_protocol_version=TLSv1.2`. The password goes into a 0600 pgpass file, never into argv or logs. Ambient `PG*` variables are cleared.

### Log safety (A02-002)

- Output is built from fixed texts, check IDs, counts, HTTP status codes, SQLSTATE codes and values matched against strict patterns (versions, PostgREST codes). Response bodies, headers, exception messages, SQL error texts and NOTICE texts are never printed.
- HTTP requests never follow redirects (`redirect: "manual"`); a redirect is reported as a failure.
- The project URL must match `https://<ref>.supabase.co` exactly on the raw string.
- Regression tests: `check-api.mjs --self-test` (mock servers that echo keys in bodies and redirect to a second server: no key fragment of 8+ characters in the output, nothing reaches the redirect target), `cloudlib.py self-test` (no URL part in refusal messages), `test-local.sh` CT-21.

### Dry run (A02-003)

- Before anything runs, every pending migration and `rls_test.sql` is scanned (`cloudlib.py scan`): top-level `BEGIN/COMMIT/ROLLBACK/END/ABORT/SAVEPOINT/RELEASE/PREPARE TRANSACTION`, `CALL`, `CREATE PROCEDURE`, `VACUUM`, `CONCURRENTLY`, `CREATE/ALTER/DROP DATABASE`, `ALTER SYSTEM`, `dblink`, `COPY`, `DROP SCHEMA/TABLE/OWNED`, `TRUNCATE`, `SET TRANSACTION`, and psql meta-commands other than `\set`, `\echo`, `\o [/dev/null]` (also `\set AUTOCOMMIT` / `\set ON_ERROR_STOP off`) are refused. Function bodies, strings and comments are not mistaken for statements.
- The plan records `txid_current()` after `BEGIN` and compares it at the end: a different id means something committed, and the run fails.
- A fingerprint (relations, columns, functions with bodies and grants, policies, triggers, schemas, row counts of `public`, `supabase_migrations` and `auth.users`) is taken before and after; it must be identical.
- Success means: exit code 0 **and** same transaction id **and** identical fingerprint **and** exactly the IDs in `supabase/tests/rls_test.expected` (108) passed, no duplicates.
- Locally tested both ways (`test-local.sh` CT-04, CT-05): success, and a deliberate error after all fixtures exist.
- Limitations of transactional testing: sequence values advance and are not rolled back (identity columns; excluded from the fingerprint, harmless); the tests cannot observe concurrent sessions or real HTTP/JWT handling (covered by `rls-http`); an aborted connection rolls back but cannot report results.

### Migration integrity (A02-004)

- `supabase/migrations/CHECKSUMS` lists `sha256  version  name` for every migration. CI (`scripts/check-migrations.sh`, required DB job) checks that it matches the files, that every line already on `main` is unchanged (history is append-only) and that new versions sort after main's.
- The project keeps `supabase_migrations.schema_migrations` (same table and columns as the Supabase CLI) plus `supabase_migrations.sg_migration_checksums (version, name, sha256, applied_at)` written in the same transaction as each migration.
- Any mismatch stops the workflow; nothing is rewritten automatically. Fixing drift is a manual, owner-approved step.

### RLS validation (A02-005)

Two layers, reported separately:

1. **SQL tests, simulated JWT** (`rls_test.sql`, `request.jwt.claim.sub`): 108 checks with fixture rows, run in the rolled-back transaction.
2. **HTTP tests, real JWT** (`rls-http.mjs`): two synthetic accounts created through the Admin API, signed in through Auth (real access tokens), each with a real profile row. Checks: anon / A / B / service role reads; A cannot read, change or delete B's row; A cannot raise its role (admin, reviewer) or create a profile for another id; A can change its own name (positive control); internal functions are not callable; a forged JWT and user/anon keys are rejected by the Admin API. Then both accounts are deleted and the absence of their rows verified.

Revision-history isolation over HTTP needs revision rows, which only an attributed server write can create (SUPA-002); until then it is covered by the SQL tests.

## Security properties of the workflow

- `workflow_dispatch` only; no `push`, `pull_request` or `pull_request_target` trigger, so unmerged code never runs with the secrets.
- The job refuses any ref other than `main`, in addition to the environment's branch policy. Local-test switches are cleared in the cloud job and refused when the job is `cloud`.
- `permissions: contents: read`; `persist-credentials: false`; actions pinned to commit SHAs; no `npm install` (Node built-ins, Python standard library, `psql`, `openssl`).
- `concurrency: supabase-development`, never cancelled half-way.
- Workflow inputs reach the scripts as environment variables, never interpolated into shell code.

## Consequence for Stage 02

Only code on `main` can reach the project. Cloud verification of new migrations or new test scripts (for example `learning_events`, Auth tests) needs them on `main` first, through a reviewed pull request approved by the owner.

## Known limitations

- Email confirmation and password reset are tested through the Admin API (`generateLink`) on synthetic accounts; no SMTP is configured (owner decision).
- The environment's secrets and branch policy cannot be read from the build environment (GitHub API 403); they are verified by running the workflow.
