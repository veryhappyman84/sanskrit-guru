#!/usr/bin/env bash
# Local regression tests for scripts/cloud/* (audit A02-001…A02-004), run in the required
# "SQL migrations + RLS checks" CI job against a throwaway PostgreSQL with the Supabase stubs.
# No cloud access. Example:
#   DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres scripts/cloud/test-local.sh
set -uo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DB="sg_cloudtest_$$"
DB2="sg_cloudtest_drift_$$"
TMP="$(mktemp -d)"
PASSED=0
cleanup() { for d in "$DB" "$DB2"; do psql "$DATABASE_URL" -qc "drop database if exists $d" >/dev/null 2>&1; done; rm -rf "$TMP"; }
trap cleanup EXIT

url_for() { python3 -c 'import sys,urllib.parse as u;p=u.urlsplit(sys.argv[1]);print(u.urlunsplit(p._replace(path="/"+sys.argv[2])))' "$DATABASE_URL" "$1"; }
conninfo_for() { python3 -c 'import sys,urllib.parse as u;p=u.urlsplit(sys.argv[1]);print(f"host={p.hostname} port={p.port or 5432} user={p.username} password={p.password} dbname={sys.argv[2]}")' "$DATABASE_URL" "$1"; }

ok() { echo "PASS CT-$1 $2"; PASSED=$((PASSED + 1)); }
bad() { echo "FAIL CT-$1 $2"; echo "---- output ----"; cat "$TMP/out"; exit 1; }
run() { (cd "$ROOT" && env SG_LOCAL_TEST=1 SG_TEST_CONNINFO="$CI_CONN" GITHUB_JOB=db-migrations GITHUB_STEP_SUMMARY= "$@") >"$TMP/out" 2>&1; }
has() { grep -qE "$1" "$TMP/out"; }

psql "$DATABASE_URL" -qc "create database $DB" >/dev/null
psql "$(url_for "$DB")" -q -f "$ROOT/supabase/tests/supabase_stubs.sql" >/dev/null
CI_CONN="$(conninfo_for "$DB")"
fp() { psql "$(url_for "$DB")" -tAc "select count(*) from pg_namespace where nspname in ('t') union all select count(*) from auth.users union all select count(*) from information_schema.tables where table_schema='public'" | tr '\n' ' '; }

python3 -I "$ROOT/scripts/cloud/cloudlib.py" self-test >"$TMP/out" 2>&1 && ok 01 "cloudlib self-test ($(grep -oE '[0-9]+/[0-9]+' "$TMP/out"))" || bad 01 "cloudlib self-test"
node "$ROOT/scripts/cloud/check-api.mjs" --self-test >"$TMP/out" 2>&1 && ok 02 "check-api self-test ($(grep -oE '[0-9]+/[0-9]+' "$TMP/out" | tail -1))" || bad 02 "check-api self-test"

run bash scripts/cloud/db.sh status; has "pending migrations: 5" && has "schema public is empty" && ok 03 "status on an empty project: 5 pending, no drift" || bad 03 "status"

before="$(fp)"
run bash scripts/cloud/db.sh verify
{ [ $? -eq 0 ] && has "no persistent changes" && has "same transaction id" && has "exactly the expected 108 SQL checks"; } || bad 04 "verify success"
[ "$(fp)" = "$before" ] && ok 04 "verify succeeds, 108 expected checks, nothing left behind (independent count check)" || bad 04 "verify left data behind"

run env SG_INJECT_FAILURE=1 bash scripts/cloud/db.sh verify
{ [ $? -ne 0 ] && has "no persistent changes" && has "SQLSTATE 22012" && [ "$(fp)" = "$before" ]; } && ok 05 "deliberate failure after fixtures: rolled back, nothing left behind" || bad 05 "failure rollback"

run bash scripts/cloud/db.sh apply; { [ $? -ne 0 ] && has "confirmation text"; } && ok 06 "apply refused without confirmation" || bad 06 "apply without confirm"

psql "$(url_for "$DB")" -qc "insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ff', 'someone@gmail.com')"
run env CONFIRM=apply-pending-migrations bash scripts/cloud/db.sh apply; { [ $? -ne 0 ] && has "non-synthetic account"; } && ok 07 "apply refused while a non-synthetic account exists" || bad 07 "real users"
psql "$(url_for "$DB")" -qc "delete from auth.users"
[ "$(psql "$(url_for "$DB")" -tAc "select count(*) from information_schema.tables where table_schema='public'")" = 0 ] && ok 08 "refused apply changed nothing" || bad 08 "refused apply changed something"

run env CONFIRM=apply-pending-migrations bash scripts/cloud/db.sh apply; { [ $? -eq 0 ] && has "applied 5 migration" && has "applied migrations: 5, all known"; } && ok 09 "apply: 5 migrations with checksum records" || bad 09 "apply"
run bash scripts/cloud/db.sh verify; { [ $? -eq 0 ] && has "0 pending migration\(s\) \+ exactly the expected 108"; } && ok 10 "verify after apply: 108 checks on the applied schema" || bad 10 "verify after apply"

P="$(url_for "$DB")"
psql "$P" -qc "update supabase_migrations.sg_migration_checksums set sha256 = repeat('0', 64) where version = '20261215000200'"
run bash scripts/cloud/db.sh status; { [ $? -ne 0 ] && has "SHA-256 mismatch"; } && ok 11 "modified migration detected (SHA-256)" || bad 11 "sha mismatch"
psql "$P" -qc "update supabase_migrations.sg_migration_checksums set sha256 = '$(awk '$2=="20261215000200"{print $1}' "$ROOT/supabase/migrations/CHECKSUMS")' where version = '20261215000200'"
psql "$P" -qc "insert into supabase_migrations.schema_migrations (version, name) values ('29990101000000', 'x'); insert into supabase_migrations.sg_migration_checksums (version, name, sha256) values ('29990101000000', 'x', repeat('a', 64))"
run bash scripts/cloud/db.sh status; { [ $? -ne 0 ] && has "no migration file here"; } && ok 12 "unknown applied version detected" || bad 12 "unknown version"
psql "$P" -qc "delete from supabase_migrations.schema_migrations where version = '29990101000000'"
run bash scripts/cloud/db.sh status; { [ $? -ne 0 ] && has "checksum record 29990101000000 without"; } && ok 13 "orphan checksum record detected" || bad 13 "orphan checksum"
psql "$P" -qc "delete from supabase_migrations.sg_migration_checksums where version in ('29990101000000', '20261215000400')"
run bash scripts/cloud/db.sh status; { [ $? -ne 0 ] && has "no checksum record"; } && ok 14 "migration applied outside the workflow detected" || bad 14 "missing checksum"
psql "$P" -qc "insert into supabase_migrations.sg_migration_checksums (version, name, sha256) values ('20261215000400', 'sec021_sec022', '$(awk '$2=="20261215000400"{print $1}' "$ROOT/supabase/migrations/CHECKSUMS")')"
run bash scripts/cloud/db.sh status; [ $? -eq 0 ] && ok 15 "state consistent again" || bad 15 "restore"

# Drift: tables without recorded migrations.
psql "$DATABASE_URL" -qc "create database $DB2" >/dev/null
psql "$(url_for "$DB2")" -q -f "$ROOT/supabase/tests/supabase_stubs.sql" >/dev/null
psql "$(url_for "$DB2")" -qc "create table public.profiles (id uuid)"
CI_CONN="$(conninfo_for "$DB2")" run bash scripts/cloud/db.sh status; true
(cd "$ROOT" && env SG_LOCAL_TEST=1 SG_TEST_CONNINFO="$(conninfo_for "$DB2")" GITHUB_JOB=db-migrations bash scripts/cloud/db.sh status) >"$TMP/out" 2>&1
{ [ $? -ne 0 ] && has "drift: 1 table"; } && ok 16 "schema drift without migration records detected" || bad 16 "drift"

# Transaction-escaping SQL in a new migration is refused before anything runs.
mkdir -p "$TMP/repo" && cp -r "$ROOT/scripts" "$ROOT/supabase" "$TMP/repo/"
printf 'create table public.x (id int);\ncommit;\n' >"$TMP/repo/supabase/migrations/29990101000000_escape.sql"
python3 -I "$ROOT/scripts/cloud/cloudlib.py" checksums "$TMP"/repo/supabase/migrations/*.sql >"$TMP/repo/supabase/migrations/CHECKSUMS"
(cd "$TMP/repo" && env SG_LOCAL_TEST=1 SG_TEST_CONNINFO="$(conninfo_for "$DB")" GITHUB_JOB=db-migrations bash scripts/cloud/db.sh verify) >"$TMP/out" 2>&1
{ [ $? -ne 0 ] && has "SQL scan refused"; } && ok 17 "migration with COMMIT refused before execution" || bad 17 "scan"
[ "$(psql "$P" -tAc "select to_regclass('public.x') is null")" = t ] && ok 18 "refused migration did not run" || bad 18 "escape ran"
# A file that does not match CHECKSUMS is refused.
printf -- '-- edited\n' >>"$TMP/repo/supabase/migrations/20261215000000_init_schema.sql"
(cd "$TMP/repo" && env SG_LOCAL_TEST=1 SG_TEST_CONNINFO="$(conninfo_for "$DB")" GITHUB_JOB=db-migrations bash scripts/cloud/db.sh status) >"$TMP/out" 2>&1
{ [ $? -ne 0 ] && has "do not match supabase/migrations/CHECKSUMS"; } && ok 19 "edited migration file refused (CHECKSUMS)" || bad 19 "edited file"

# Test settings are refused in the cloud job.
(cd "$ROOT" && env SG_LOCAL_TEST=1 SG_TEST_CONNINFO="x" GITHUB_JOB=cloud bash scripts/cloud/db.sh status) >"$TMP/out" 2>&1
{ [ $? -ne 0 ] && has "not allowed here"; } && ok 20 "test connection settings refused in the cloud job" || bad 20 "test-mode guard"

# Leak checks: refusals and connection errors never print URL parts.
REF=abcdefghijklmnopqrst
leak_check() { # $1 id, $2 url
  (cd "$ROOT" && env -u SG_TEST_CONNINFO SUPABASE_PROJECT_REF="$REF" SUPABASE_DB_URL="$2" SUPABASE_DB_CA_CERT="" bash scripts/cloud/db.sh check) >"$TMP/out" 2>&1
  local rc=$?
  for s in S3cretPW zzleakhost "postgres.$REF" evil.example; do grep -q "$s" "$TMP/out" && bad "$1" "output contains a URL part ($s)"; done
  [ $rc -ne 0 ] || bad "$1" "bad URL accepted"
}
leak_check 21a "postgresql://postgres.$REF:S3cretPW@zzleakhost.example.com:5432/postgres"
leak_check 21b "postgresql://postgres.$REF:S3cretPW@aws-0-zzleakhost.pooler.supabase.com:5432/postgres?sslmode=require"
leak_check 21c "postgresql://postgres.$REF:S3cretPW@aws-0-zzleakhost.pooler.supabase.com:5432/postgres?host=evil.example"
leak_check 21d "postgresql://postgres.$REF:S3cretPW@aws-0-zzleakhost.pooler.supabase.com:5432/postgres"
ok 21 "no URL, host, user or password in the output of refused or failed connections (4 cases)"

echo "cloud script tests: $PASSED passed, 0 failed"
