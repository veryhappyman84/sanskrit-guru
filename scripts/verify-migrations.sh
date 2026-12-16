#!/usr/bin/env bash
# Apply supabase/migrations to throwaway PostgreSQL databases and run the security tests.
#   1. Fresh install: all migrations, then supabase/tests/rls_test.sql
#   1b. Learning events (A01-009), incl. 20 concurrent replays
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

echo "== learning events (A01-009)"
LOG3="$(mktemp)"
if ! psql "$T1" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/learning_events_test.sql" >"$LOG3" 2>&1; then
  grep -E "PASS|FAIL|ERROR" "$LOG3" | sed 's/^.*NOTICE: *//'; echo "LEARNING EVENT CHECKS FAILED" >&2; exit 1
fi
report "$LOG3" "learning events"

echo "== concurrent replays of one event (A01-009)"
# 20 sessions submit the same event id at the same time; exactly one may apply.
A_ID="00000000-0000-0000-0000-00000000000a"
EV="20000000-0000-4000-8000-000000000001"
before="$(psql "$T1" -tAq -c "select count(*) from public.learner_quiz_attempts where user_id = '$A_ID'")"
epoch="$(psql "$T1" -tAq -c "select progress_epoch from public.profiles where id = '$A_ID'")"
CONC="$(mktemp -d)"
for i in $(seq 1 20); do
  psql "$T1" -tAq -v ON_ERROR_STOP=1 >"$CONC/$i" 2>&1 <<SQL &
set role authenticated;
select set_config('request.jwt.claim.sub', '$A_ID', false);
select public.record_learning_event('$EV', 'quiz_completed', $epoch, '2026-12-01T00:00:00Z',
  '{"lessonId":null,"exerciseType":"mixed","total":5,"correct":4,"score":80,"mistakes":["c-ka"]}');
SQL
done
wait
applied="$(cat "$CONC"/* | grep -c '^applied$' || true)"
dups="$(cat "$CONC"/* | grep -c '^duplicate$' || true)"
after="$(psql "$T1" -tAq -c "select count(*) from public.learner_quiz_attempts where user_id = '$A_ID'")"
rm -rf "$CONC"
if [ "$applied" != "1" ] || [ "$dups" != "19" ] || [ "$after" != "$((before + 1))" ]; then
  echo "FAIL LEV-C1 concurrent replays: applied=$applied duplicate=$dups attempts $before -> $after" >&2; exit 1
fi
echo "PASS LEV-C1 20 concurrent replays: 1 applied, 19 duplicate, progress incremented once"
CONC_PASS=1
rm -f "$LOG3.keep"; cp "$LOG3" "$LOG3.keep"; rm -f "$LOG3"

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
echo "total passed: $(( $(grep -cE 'NOTICE: +PASS' "$LOG") + $(grep -cE 'NOTICE: +PASS' "$LOG3.keep") + CONC_PASS + $(grep -cE 'NOTICE: +PASS' "$LOG2") ))  failed: 0"
rm -f "$LOG3.keep"
