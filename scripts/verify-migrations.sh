#!/usr/bin/env bash
# Apply supabase/migrations to throwaway PostgreSQL databases and run the security tests.
#   1. Fresh install: all migrations, then supabase/tests/rls_test.sql
#   2. Upgrade (SEC-022): migrations up to 000200, legacy data, remaining migrations, then checks
# Requires: psql and a reachable PostgreSQL server (DATABASE_URL, superuser).
# Example: DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres scripts/verify-migrations.sh
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB1="sg_verify_$$"
DB2="sg_upgrade_$$"
LOG="$(mktemp)"
LOG2="$(mktemp)"

cleanup() {
  for db in "$DB1" "$DB2"; do psql "$DATABASE_URL" -q -c "drop database if exists ${db};" >/dev/null 2>&1 || true; done
  rm -f "$LOG" "$LOG2"
}
trap cleanup EXIT

url_for() { python3 -c 'import sys,urllib.parse as u;p=u.urlsplit(sys.argv[1]);print(u.urlunsplit(p._replace(path="/"+sys.argv[2])))' "$DATABASE_URL" "$1"; }
apply() { echo "  applying $(basename "$2")"; psql "$1" -v ON_ERROR_STOP=1 -q -f "$2"; }
report() {
  local log="$1" label="$2"
  grep -E "NOTICE: +PASS" "$log" | sed 's/^.*NOTICE: *//'
  echo "$label passed: $(grep -cE 'NOTICE: +PASS' "$log")  failed: 0"
}

MIGRATIONS=("$ROOT"/supabase/migrations/*.sql)

echo "== fresh install"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "create database ${DB1};"
T1="$(url_for "$DB1")"
psql "$T1" -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/tests/supabase_stubs.sql"
for f in "${MIGRATIONS[@]}"; do apply "$T1" "$f"; done
if ! psql "$T1" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/rls_test.sql" >"$LOG" 2>&1; then
  grep -E "PASS|FAIL|ERROR" "$LOG" | sed 's/^.*NOTICE: *//'; echo "DATABASE CHECKS FAILED" >&2; exit 1
fi
report "$LOG" "fresh install"
if ! diff <(sort "$ROOT/supabase/tests/rls_test.expected") <(grep -oE 'NOTICE: +PASS [A-Z0-9]+-[0-9A-Za-z]+' "$LOG" | awk '{print $NF}' | sort) >/dev/null; then
  echo "FAIL the checks that ran differ from supabase/tests/rls_test.expected (update the manifest when tests are added)" >&2; exit 1
fi
echo "PASS ran exactly the $(wc -l <"$ROOT/supabase/tests/rls_test.expected") checks listed in rls_test.expected"

echo "== upgrade from the Stage 00.1 schema (SEC-022)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "create database ${DB2};"
T2="$(url_for "$DB2")"
psql "$T2" -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/tests/supabase_stubs.sql"
for f in "${MIGRATIONS[@]}"; do
  case "$(basename "$f")" in 20261215000000_*|20261215000100_*|20261215000200_*) apply "$T2" "$f" ;; esac
done
psql "$T2" -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/tests/upgrade_pre.sql"
for f in "${MIGRATIONS[@]}"; do
  case "$(basename "$f")" in 20261215000000_*|20261215000100_*|20261215000200_*) ;; *) apply "$T2" "$f" ;; esac
done
if ! psql "$T2" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/upgrade_post.sql" >"$LOG2" 2>&1; then
  grep -E "PASS|FAIL|ERROR" "$LOG2" | sed 's/^.*NOTICE: *//'; echo "UPGRADE CHECKS FAILED" >&2; exit 1
fi
report "$LOG2" "upgrade"
echo "total passed: $(( $(grep -cE 'NOTICE: +PASS' "$LOG") + $(grep -cE 'NOTICE: +PASS' "$LOG2") ))  failed: 0"
