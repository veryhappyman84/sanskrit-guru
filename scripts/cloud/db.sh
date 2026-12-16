#!/usr/bin/env bash
# D02.1 / D02.4: database tasks for the Supabase development project.
# Runs in the manual "Supabase cloud (development)" workflow, from main only.
#
#   db.sh check     connection, TLS, Session Pooler, roles (read-only)
#   db.sh status    applied vs. pending migrations, drift warning (read-only)
#   db.sh verify    in ONE transaction that is always rolled back: apply the pending
#                   migrations, then run supabase/tests/rls_test.sql. Changes nothing.
#   db.sh apply     verify first; then apply each pending migration in its own
#                   transaction and record it in supabase_migrations.schema_migrations.
#                   Requires CONFIRM=apply-pending-migrations. Never drops or resets.
#
# Reads SUPABASE_DB_URL and SUPABASE_PROJECT_REF. Never prints the URL, host, user or
# password; connection errors are reduced to a category.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TASK="${1:-}"
: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is required}"
: "${SUPABASE_PROJECT_REF:?SUPABASE_PROJECT_REF is required}"

export PGCONNECT_TIMEOUT=15
export PGAPPNAME="sanskrit-guru-cloud-check"
# TLS is required unless the URL itself asks for something stricter (verify-ca/verify-full).
export PGSSLMODE="${PGSSLMODE:-require}"

summary() { if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$*" >>"$GITHUB_STEP_SUMMARY"; fi; }
pass() { echo "PASS $*"; summary "| PASS | $* |"; }
warn() { echo "WARN $*"; summary "| WARN | $* |"; }
fail() { echo "FAIL $*"; summary "| FAIL | $* |"; exit 1; }

# Classify a libpq error without echoing it (it contains host and user names).
classify() {
  local f="$1"
  if grep -qi "password authentication failed" "$f"; then echo "authentication failed (wrong password in SUPABASE_DB_URL?)"
  elif grep -qi "tenant or user not found" "$f"; then echo "pooler: tenant or user not found (user must be postgres.<project ref>)"
  elif grep -qi "could not translate host name" "$f"; then echo "DNS: host name not found"
  elif grep -qiE "timeout|timed out" "$f"; then echo "connection timed out"
  elif grep -qi "ssl" "$f"; then echo "TLS negotiation failed"
  elif grep -qi "connection refused" "$f"; then echo "connection refused"
  elif grep -qi "max client" "$f"; then echo "pooler: too many clients"
  elif grep -qi "permission denied" "$f"; then echo "permission denied: $(grep -oiE 'permission denied for [a-z_ ]+ [a-z_."]+' "$f" | head -1)"
  elif grep -qE "ERROR: +|FATAL: +" "$f"; then echo "SQL error: $(grep -oE '(ERROR|FATAL): +[^\"]{0,120}' "$f" | head -1)"
  else echo "other error"; fi
}

q() { psql "$SUPABASE_DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 "$@"; }

url_shape() {
  python3 - <<'PY'
import os, urllib.parse as u
p = u.urlsplit(os.environ["SUPABASE_DB_URL"])
ref = os.environ["SUPABASE_PROJECT_REF"]
host = p.hostname or ""
q = dict(u.parse_qsl(p.query))
print("scheme_ok" if p.scheme in ("postgres", "postgresql") else "scheme_bad")
if host.endswith(".pooler.supabase.com"):
    print("pooler")
    print("session" if (p.port or 5432) == 5432 else ("transaction" if p.port == 6543 else "port_other"))
    print("user_ok" if p.username == f"postgres.{ref}" else "user_bad")
elif host == f"db.{ref}.supabase.co":
    print("direct"); print("-"); print("user_ok" if p.username == "postgres" else "user_bad")
else:
    print("host_other"); print("-"); print("-")
print("sslmode=" + q.get("sslmode", "(not set; PGSSLMODE=require)"))
print("db_ok" if p.path in ("/postgres", "") else "db_other")
PY
}

do_check() {
  summary "### Supabase database checks"; summary ""; summary "| Result | Check |"; summary "| --- | --- |"
  mapfile -t s < <(url_shape)
  [ "${s[0]}" = scheme_ok ] && pass "DB URL scheme postgres(ql)://" || fail "DB URL scheme is not postgres(ql)://"
  case "${s[1]}" in
    pooler) pass "host is the Supabase Session/Transaction Pooler (*.pooler.supabase.com)" ;;
    direct) warn "host is the direct connection db.<ref>.supabase.co (expected the Session Pooler)" ;;
    *) fail "host is neither the Supabase pooler nor db.<ref>.supabase.co" ;;
  esac
  case "${s[2]}" in
    session) pass "pooler port 5432 = session mode (SET ROLE and multi-statement sessions work)" ;;
    transaction) fail "pooler port 6543 = transaction mode; the tests need session mode (port 5432)" ;;
    -) : ;;
    *) fail "unexpected pooler port" ;;
  esac
  [ "${s[3]}" = user_ok ] && pass "DB user matches the project ref" || fail "DB user does not match the project ref (expected postgres.<ref> for the pooler)"
  case "${s[4]}" in
    *disable*|*allow*|*prefer*) fail "URL ${s[4]} does not require TLS" ;;
    *) pass "TLS required (${s[4]})" ;;
  esac
  [ "${s[5]}" = db_ok ] && pass "database name postgres" || warn "database name is not 'postgres'"

  local err; err="$(mktemp)"
  if ! out="$(q -c "select concat_ws('|',
      current_user,
      split_part(current_setting('server_version'), ' ', 1),
      coalesce((select ssl::text from pg_stat_ssl where pid = pg_backend_pid()), 'unknown'),
      coalesce((select version from pg_stat_ssl where pid = pg_backend_pid()), '-'),
      (select rolsuper::text from pg_roles where rolname = current_user),
      (select count(*) from pg_roles where rolname in ('anon','authenticated','service_role'))::text,
      (to_regprocedure('auth.uid()') is not null)::text,
      (to_regclass('auth.users') is not null)::text)" 2>"$err")"; then
    fail "connection: $(classify "$err")"
  fi
  IFS='|' read -r user ver ssl sslver superuser roles has_uid has_users <<<"$out"
  pass "connected (PostgreSQL $ver)"
  [ "$ssl" = true ] && pass "connection encrypted ($sslver)" || fail "connection is not encrypted"
  [ "$superuser" = false ] && pass "connected role is not a superuser (as expected on Supabase)" || warn "connected role is a superuser"
  [ "$roles" = 3 ] && pass "Supabase roles anon, authenticated, service_role exist" || fail "Supabase API roles missing ($roles/3)"
  [ "$has_uid" = true ] && [ "$has_users" = true ] && pass "auth.uid() and auth.users exist" || fail "auth schema incomplete"
  if q -c "begin; set local role authenticated; select 1; rollback;" >/dev/null 2>"$err"; then
    pass "can SET ROLE authenticated (needed for RLS tests)"
  else
    fail "cannot SET ROLE authenticated: $(classify "$err")"
  fi
  if q -c "begin; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001', true); select auth.uid() = '00000000-0000-0000-0000-000000000001'::uuid; rollback;" 2>"$err" | grep -qx t; then
    pass "auth.uid() reads request.jwt.claim.sub"
  else
    fail "auth.uid() does not read request.jwt.claim.sub"
  fi
  rm -f "$err"
}

local_migrations() { ls "$ROOT"/supabase/migrations/*.sql | sort; }
version_of() { basename "$1" | sed -E 's/^([0-9]{14})_.*/\1/'; }

applied_versions() {
  if [ "$(q -c "select to_regclass('supabase_migrations.schema_migrations') is not null")" = t ]; then
    q -c "select coalesce(string_agg(version, ' ' order by version), '') from supabase_migrations.schema_migrations"
  fi
}

pending_files() {
  local applied; applied=" $(applied_versions) "
  for f in $(local_migrations); do
    v="$(version_of "$f")"
    [[ "$v" =~ ^[0-9]{14}$ ]] || { echo "bad migration file name: $(basename "$f")" >&2; exit 1; }
    [[ "$applied" == *" $v "* ]] || echo "$f"
  done
}

do_status() {
  summary "### Migrations"; summary ""
  local applied; applied="$(applied_versions)"
  echo "applied in the project: ${applied:-none}"
  summary "Applied: ${applied:-none}"; summary ""
  for v in $applied; do
    ls "$ROOT"/supabase/migrations/"$v"_*.sql >/dev/null 2>&1 || warn "applied version $v has no file in this commit"
  done
  local pend; pend="$(pending_files | xargs -r -n1 basename)"
  echo "pending: ${pend:-none}" | tr '\n' ' '; echo
  summary "Pending: $(echo "${pend:-none}" | tr '\n' ' ')"; summary ""
  if [ -z "$applied" ]; then
    drift="$(q -c "select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('profiles','courses','lessons','content_revisions')")"
    if [ "$drift" != 0 ]; then
      fail "drift: project tables exist but no migrations are recorded; refusing to continue"
    fi
    pass "schema clean: no project tables and no recorded migrations"
  fi
}

do_verify() {
  local plan; plan="$(mktemp)"
  {
    echo '\set ON_ERROR_STOP on'
    echo 'begin;'
    for f in $(pending_files); do echo "\\echo applying $(basename "$f")"; echo "\\i $f"; done
    echo "\\echo running rls_test.sql"
    echo "\\i $ROOT/supabase/tests/rls_test.sql"
    echo 'rollback;'
  } >"$plan"
  local log; log="$(mktemp)"
  if psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f "$plan" >"$log" 2>&1; then
    grep -E "^applying|^running" "$log" || true
    grep -E "NOTICE: +PASS" "$log" | sed 's/^.*NOTICE: *//'
    local n; n="$(grep -cE 'NOTICE: +PASS' "$log")"
    pass "dry run: pending migrations + $n database security checks passed on the real project, then rolled back"
  else
    grep -E "^applying|^running" "$log" || true
    grep -E "NOTICE: +PASS" "$log" | sed 's/^.*NOTICE: *//' | tail -5
    grep -E "NOTICE: +FAIL" "$log" | sed 's/^.*NOTICE: *//' || true
    echo "last step before the error: $(grep -E '^applying|^running|NOTICE: +PASS' "$log" | tail -1 | sed 's/^.*NOTICE: *//')"
    fail "dry run failed: $(classify "$log") — nothing was changed (transaction rolled back)"
  fi
  rm -f "$plan" "$log"
}

do_apply() {
  [ "${CONFIRM:-}" = "apply-pending-migrations" ] || fail "apply needs the confirmation text 'apply-pending-migrations'"
  do_status
  do_verify
  q -c "create schema if not exists supabase_migrations;
        create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);" >/dev/null
  local n=0
  for f in $(pending_files); do
    v="$(version_of "$f")"; name="$(basename "$f" .sql | sed -E 's/^[0-9]{14}_//')"
    [[ "$name" =~ ^[a-z0-9_]+$ ]] || fail "unexpected migration name"
    echo "applying $(basename "$f")"
    local err; err="$(mktemp)"
    if ! psql "$SUPABASE_DB_URL" -X -q -v ON_ERROR_STOP=1 -1 \
        -f "$f" \
        -c "insert into supabase_migrations.schema_migrations (version, name) values ('$v', '$name')" >/dev/null 2>"$err"; then
      fail "applying $(basename "$f") failed: $(classify "$err") — this migration was rolled back; earlier ones stay applied"
    fi
    n=$((n + 1))
  done
  pass "applied $n migration(s)"
  do_status
}

case "$TASK" in
  check) do_check ;;
  status) do_status ;;
  verify) do_status; do_verify ;;
  apply) do_apply ;;
  *) echo "usage: db.sh check|status|verify|apply" >&2; exit 2 ;;
esac
