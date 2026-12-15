#!/usr/bin/env bash
# Apply supabase/migrations to a throwaway PostgreSQL database and run the security tests.
# Requires: psql and a reachable PostgreSQL server (DATABASE_URL, superuser).
# Example: DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres scripts/verify-migrations.sh
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="sg_verify_$$"
LOG="$(mktemp)"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "create database ${DB};"
cleanup() { psql "$DATABASE_URL" -q -c "drop database if exists ${DB};" >/dev/null 2>&1 || true; rm -f "$LOG"; }
trap cleanup EXIT

TARGET="$(python3 -c 'import sys,urllib.parse as u;p=u.urlsplit(sys.argv[1]);print(u.urlunsplit(p._replace(path="/"+sys.argv[2])))' "$DATABASE_URL" "$DB")"

psql "$TARGET" -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/tests/supabase_stubs.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "applying $(basename "$f")"
  psql "$TARGET" -v ON_ERROR_STOP=1 -q -f "$f"
done

if ! psql "$TARGET" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/rls_test.sql" >"$LOG" 2>&1; then
  grep -E "PASS|FAIL|ERROR" "$LOG" | sed 's/^.*NOTICE: *//'
  echo "DATABASE CHECKS FAILED" >&2
  exit 1
fi
grep -E "NOTICE: +PASS" "$LOG" | sed 's/^.*NOTICE: *//'
echo "passed: $(grep -cE 'NOTICE: +PASS' "$LOG")  failed: 0"
