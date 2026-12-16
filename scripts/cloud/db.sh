#!/usr/bin/env bash
# D02.1 / D02.4: database tasks for the Supabase development project.
# Runs in the manual "Supabase cloud (development)" workflow, from main only.
#
#   db.sh check     connection with verified TLS (verify-full), Session Pooler, roles. Read-only.
#   db.sh status    migration integrity (SHA-256), drift, pending list, data check. Read-only.
#   db.sh verify    status, then in ONE transaction that is always rolled back: pending
#                   migrations + supabase/tests/rls_test.sql. Proves that nothing was committed
#                   (same transaction id at the end, identical schema/row fingerprint before and
#                   after) and that exactly the expected set of checks passed.
#   db.sh apply     verify, then each pending migration in its own transaction together with its
#                   checksum record. Needs CONFIRM=apply-pending-migrations. Never drops or resets.
#
# Output is limited to fixed messages, check IDs, counts and SQLSTATE codes (audit A02-002):
# no URL, host, user, password, raw SQL error text or NOTICE text is printed.
set -euo pipefail
umask 077

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LIB=(python3 -I "$ROOT/scripts/cloud/cloudlib.py")
TASK="${1:-}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

summary() { if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$*" >>"$GITHUB_STEP_SUMMARY"; fi; }
pass() { echo "PASS $*"; summary "| PASS | $* |"; }
info() { echo "INFO $*"; summary "| INFO | $* |"; }
fail() { echo "FAIL $*"; summary "| FAIL | $* |"; exit 1; }

# Never let ambient libpq settings change the connection.
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSSLMODE PGSSLROOTCERT PGSERVICE \
  PGSERVICEFILE PGOPTIONS PGREQUIRESSL PGSSLNEGOTIATION PGSSLCERT PGSSLKEY 2>/dev/null || true
export PSQLRC=/dev/null

LOCAL_TEST=0
if [ -n "${SG_TEST_CONNINFO:-}" ]; then
  # Local tests only (CI job "db-migrations"), never in the cloud job.
  if [ "${SG_LOCAL_TEST:-}" != 1 ] || [ "${GITHUB_JOB:-}" = cloud ]; then fail "test connection settings are not allowed here"; fi
  CONNINFO="$SG_TEST_CONNINFO"
  LOCAL_TEST=1
  info "local test database (not Supabase)"
else
  : "${SUPABASE_DB_URL:?SUPABASE_DB_URL is required}"
  : "${SUPABASE_PROJECT_REF:?SUPABASE_PROJECT_REF is required}"
  if [ -n "${SUPABASE_DB_CA_CERT:-}" ]; then
    printf '%s\n' "$SUPABASE_DB_CA_CERT" >"$WORK/ca.crt"
    openssl x509 -in "$WORK/ca.crt" -noout 2>/dev/null || fail "SUPABASE_DB_CA_CERT is not a PEM certificate"
    TRUST="Supabase CA certificate (SUPABASE_DB_CA_CERT)"
    SG_CA_FILE="$WORK/ca.crt" "${LIB[@]}" conninfo "$WORK" 2>"$WORK/err" || fail "$(sed 's/^REFUSED: //' "$WORK/err")"
  else
    # libpq >= 16 can use the operating system's trusted roots; still verify-full.
    TRUST="system trust store (SUPABASE_DB_CA_CERT not provided)"
    major="$(psql --version | grep -oE '[0-9]+' | head -1)"
    [ "${major:-0}" -ge 16 ] || fail "psql $major cannot use the system trust store with verify-full; provide SUPABASE_DB_CA_CERT"
    echo system >"$WORK/system-marker"
    SG_CA_FILE="$WORK/system-marker" "${LIB[@]}" conninfo "$WORK" 2>"$WORK/err" || fail "$(sed 's/^REFUSED: //' "$WORK/err")"
    sed -i "s#sslrootcert=$WORK/system-marker #sslrootcert=system #" "$WORK/conninfo"
  fi
  export PGPASSFILE="$WORK/pgpass"
  CONNINFO="$(cat "$WORK/conninfo")"
  grep -q ' sslmode=verify-full ' <<<" $CONNINFO " || fail "internal: connection is not verify-full"
fi

# Map captured psql/libpq output to a fixed category (+ SQLSTATE, a 5-character code).
classify() {
  local f="$1" code
  code="$(sed -nE 's/.*(ERROR|FATAL): +([0-9A-Z]{5}):.*/\2/p' "$f" | head -1)"
  if grep -qiE "certificate verify failed|self[- ]signed certificate|unable to get local issuer" "$f"; then
    echo "TLS: server certificate not trusted (owner: add SUPABASE_DB_CA_CERT, see docs/SUPABASE_SETUP.md)"
  elif grep -qiE "does not match host name|server certificate for" "$f"; then echo "TLS: certificate host name mismatch"
  elif grep -qiE "sslrootcert|weak sslmode" "$f"; then echo "TLS: client trust configuration not usable"
  elif grep -qi "password authentication failed" "$f"; then echo "authentication failed"
  elif grep -qi "tenant or user not found" "$f"; then echo "pooler: tenant or user not found"
  elif grep -qi "could not translate host name" "$f"; then echo "DNS: host name not found"
  elif grep -qiE "timeout expired|timed out" "$f"; then echo "connection timed out"
  elif grep -qi "connection refused" "$f"; then echo "connection refused"
  elif [ -z "$code" ] && grep -qi "ssl" "$f"; then echo "TLS negotiation failed"
  elif [ -n "$code" ]; then
    case "$code" in
      42501) echo "SQLSTATE 42501 (insufficient privilege)" ;;
      42P01|42883|3F000|42704) echo "SQLSTATE $code (missing object)" ;;
      23*) echo "SQLSTATE $code (constraint violation)" ;;
      P0001) echo "SQLSTATE P0001 (raised by a check)" ;;
      22012) echo "SQLSTATE 22012 (division by zero)" ;;
      25*) echo "SQLSTATE $code (invalid transaction state)" ;;
      *) echo "SQLSTATE $code" ;;
    esac
  else echo "unclassified error"; fi
}

PSQL=(psql "$CONNINFO" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose)
q() { "${PSQL[@]}" -t -A "$@"; }
qq() { q "$@" 2>"$WORK/qerr" || fail "query failed: $(classify "$WORK/qerr")"; }

# ---------------------------------------------------------------------------
do_check() {
  summary "### Supabase database checks"; summary ""; summary "| Result | Check |"; summary "| --- | --- |"
  if [ "$LOCAL_TEST" = 0 ]; then
    pass "connection parameters validated: Session Pooler host, port 5432, user postgres.<ref>, database postgres, no extra URI parameters"
    info "TLS trust: $TRUST; sslmode=verify-full (certificate chain and host name), TLS >= 1.2"
    if [ -f "$WORK/ca.crt" ]; then
      info "CA certificate SHA-256 fingerprint $(openssl x509 -in "$WORK/ca.crt" -noout -fingerprint -sha256 | sed 's/.*=//'), expires $(openssl x509 -in "$WORK/ca.crt" -noout -enddate | sed 's/notAfter=//')"
    fi
  fi
  local out
  out="$(q -c "select concat_ws('|',
      split_part(current_setting('server_version'), ' ', 1),
      coalesce((select ssl::text from pg_stat_ssl where pid = pg_backend_pid()), 'unknown'),
      coalesce((select version from pg_stat_ssl where pid = pg_backend_pid()), '-'),
      (select rolsuper::text from pg_roles where rolname = current_user),
      (select count(*) from pg_roles where rolname in ('anon','authenticated','service_role'))::text,
      (to_regprocedure('auth.uid()') is not null)::text,
      (to_regclass('auth.users') is not null)::text)" 2>"$WORK/err")" || fail "connection: $(classify "$WORK/err")"
  IFS='|' read -r ver ssl sslver superuser roles has_uid has_users <<<"$out"
  [[ "$ver" =~ ^[0-9]+(\.[0-9]+)*$ ]] || ver="?"
  [[ "$sslver" =~ ^TLSv1\.[0-9]$ ]] || sslver="-"
  pass "connected (PostgreSQL $ver)"
  if [ "$LOCAL_TEST" = 1 ]; then info "TLS not checked for the local test database"
  elif [ "$ssl" = true ]; then pass "TLS in use ($sslver); certificate chain and host name verified (verify-full)"
  else fail "connection is not encrypted"; fi
  [ "$superuser" = false ] && pass "connected role is not a superuser" || info "connected role is a superuser"
  [ "$roles" = 3 ] && pass "roles anon, authenticated, service_role exist" || fail "Supabase API roles missing ($roles of 3)"
  { [ "$has_uid" = true ] && [ "$has_users" = true ]; } && pass "auth.uid() and auth.users exist" || fail "auth schema incomplete"
  q -c "begin; set local role authenticated; select 1; rollback;" >/dev/null 2>"$WORK/err" \
    && pass "SET ROLE authenticated works" || fail "SET ROLE authenticated: $(classify "$WORK/err")"
  local uidok
  uidok="$(q -c "begin; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001', true); select (auth.uid() = '00000000-0000-0000-0000-000000000001'::uuid)::text; rollback;" 2>"$WORK/err" | grep -xE 'true|false' || true)"
  [ "$uidok" = true ] && pass "auth.uid() reads request.jwt.claim.sub (used by the SQL tests)" || fail "auth.uid() does not read request.jwt.claim.sub"
}

# ---------------------------------------------------------------------------
# A02-004: integrity
local_checksums() { "${LIB[@]}" checksums "$ROOT"/supabase/migrations/*.sql; }

load_state() {
  [ "$(local_checksums)" = "$(cat "$ROOT/supabase/migrations/CHECKSUMS")" ] || fail "local migration files do not match supabase/migrations/CHECKSUMS"
  "${LIB[@]}" scan "$ROOT"/supabase/migrations/*.sql "$ROOT/supabase/tests/rls_test.sql" >"$WORK/scan" 2>&1 \
    || fail "SQL scan refused $(wc -l <"$WORK/scan") statement(s) that could end or escape a transaction"
  local has_table has_sums
  has_table="$(qq -c "select (to_regclass('supabase_migrations.schema_migrations') is not null)::text")"
  has_sums="$(qq -c "select (to_regclass('supabase_migrations.sg_migration_checksums') is not null)::text")"
  APPLIED=""; SUMS=""
  if [ "$has_table" = true ]; then APPLIED="$(qq -c "select version from supabase_migrations.schema_migrations order by version")"; fi
  if [ "$has_sums" = true ]; then SUMS="$(qq -c "select version || ' ' || sha256 from supabase_migrations.sg_migration_checksums order by version")"; fi
  PENDING=()
  while read -r _sha v name; do
    grep -qx "$v" <<<"$APPLIED" || PENDING+=("$ROOT/supabase/migrations/${v}_${name}.sql")
  done < <(local_checksums)
}

do_status() {
  summary "### Migrations"; summary ""; summary "| Result | Check |"; summary "| --- | --- |"
  load_state
  local n_applied=0 latest="" v line want got
  for v in $APPLIED; do
    [[ "$v" =~ ^[0-9]{14}$ ]] || fail "applied version with an unexpected format"
    n_applied=$((n_applied + 1)); latest="$v"
    line="$(grep -E "^[0-9a-f]{64}  $v  " "$ROOT/supabase/migrations/CHECKSUMS" || true)"
    [ -n "$line" ] || fail "drift: version $v is applied in the project but has no migration file here"
    want="$(awk '{print $1}' <<<"$line")"
    got="$(grep -E "^$v " <<<"$SUMS" | awk '{print $2}' || true)"
    [ -n "$got" ] || fail "drift: version $v is applied but has no checksum record (applied outside this workflow)"
    [ "$got" = "$want" ] || fail "drift: version $v differs from its file (SHA-256 mismatch)"
  done
  for v in $(awk '{print $1}' <<<"$SUMS"); do grep -qx "$v" <<<"$APPLIED" || fail "drift: checksum record $v without an applied migration"; done
  pass "applied migrations: $n_applied, all known and identical to their files (SHA-256)"
  local f
  for f in "${PENDING[@]}"; do
    v="$(basename "$f" | cut -c1-14)"
    if [ -n "$latest" ] && ! [[ "$v" > "$latest" ]]; then fail "pending migration $v is older than the latest applied ($latest)"; fi
  done
  if [ "${#PENDING[@]}" -eq 0 ]; then pass "pending migrations: none"
  else pass "pending migrations: ${#PENDING[@]} ($(for f in "${PENDING[@]}"; do basename "$f" | cut -c1-14; done | tr '\n' ' '))"; fi
  if [ "$n_applied" -eq 0 ]; then
    local tables; tables="$(qq -c "select count(*) from information_schema.tables where table_schema = 'public'")"
    [ "$tables" = 0 ] || fail "drift: $tables table(s) in schema public but no recorded migrations"
    pass "schema public is empty and no migrations are recorded"
  fi
  local users
  users="$(qq -c "select count(*) from auth.users")"
  REAL_USERS="$(qq -c "select count(*) from auth.users where coalesce(email, '') !~* '@example[.]com\$'")"
  info "auth.users: $users account(s); not synthetic (@example.com): $REAL_USERS"
}

# A02-003: fingerprint of everything verify could touch (sequence values excluded, see docs).
fingerprint() {
  qq -c "select md5(string_agg(x, '|' order by x)) || ' ' || count(*) from (
      select 'rel:' || n.nspname || '.' || c.relname || ':' || c.relkind::text as x
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'supabase_migrations', 't') and c.relkind <> 'S'
      union all select 'att:' || n.nspname || '.' || c.relname || '.' || a.attname || ':' || format_type(a.atttypid, a.atttypmod)
        from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'supabase_migrations') and a.attnum > 0 and not a.attisdropped and c.relkind in ('r', 'v', 'p')
      union all select 'fn:' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' || md5(p.prosrc)
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 't', 'supabase_migrations')
      union all select 'acl:' || n.nspname || '.' || p.proname || ':' || coalesce(p.proacl::text, '-')
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
      union all select 'pol:' || schemaname || '.' || tablename || '.' || policyname || ':' || md5(coalesce(qual, '') || coalesce(with_check, ''))
        from pg_policies where schemaname = 'public'
      union all select 'trg:' || c.relname || '.' || t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal
      union all select 'ns:' || nspname from pg_namespace where nspname in ('t', 'supabase_migrations')
      union all select 'rows:auth.users:' || count(*) from auth.users
      union all select 'rows:' || table_schema || '.' || table_name || ':' ||
             (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
        from information_schema.tables where table_schema in ('public', 'supabase_migrations') and table_type = 'BASE TABLE'
    ) s"
}

do_verify() {
  local before after expected_n got_n rc=0 f
  fingerprint >"$WORK/fp1"; before="$(cat "$WORK/fp1")"
  {
    echo '\set ON_ERROR_STOP on'
    echo 'begin;'
    echo 'select txid_current() as dry_run_xid \gset'
    for f in "${PENDING[@]}"; do echo "\\echo SG-STEP apply $(basename "$f" | cut -c1-14)"; echo "\\i $f"; done
    echo '\echo SG-STEP tests'
    echo "\\i $ROOT/supabase/tests/rls_test.sql"
    # Deliberate failure after all fixtures exist (local self-test of the rollback only).
    if [ "$LOCAL_TEST" = 1 ] && [ "${SG_INJECT_FAILURE:-}" = 1 ]; then echo 'select 1 / 0;'; fi
    echo "select 'SG-XID ' || case when txid_current() = :dry_run_xid then 'same' else 'changed' end;"
    echo 'rollback;'
  } >"$WORK/plan.sql"
  psql "$CONNINFO" -X -q -t -A -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f "$WORK/plan.sql" >"$WORK/out" 2>&1 || rc=$?
  grep -oE '^SG-STEP apply [0-9]{14}$' "$WORK/out" | sed 's/^SG-STEP /  dry-run /' || true
  grep -oE 'NOTICE: +(00000: +)?PASS [A-Z0-9]+-[0-9A-Za-z]+' "$WORK/out" | awk '{print $NF}' >"$WORK/ids" || true
  fingerprint >"$WORK/fp2"; after="$(cat "$WORK/fp2")"
  [ "$before" = "$after" ] || fail "dry run left changes behind (fingerprint differs); investigate before any apply"
  pass "no persistent changes: schema, functions, grants, policies, triggers and row counts identical before and after ($(awk '{print $2}' <<<"$after") items)"
  if [ "$rc" -ne 0 ]; then
    local failed; failed="$(grep -oE 'FAIL [A-Z0-9]+-[0-9A-Za-z]+' "$WORK/out" | head -1 | awk '{print $2}' || true)"
    fail "dry run failed after $(wc -l <"$WORK/ids") passed checks${failed:+ (failing check $failed)}: $(classify "$WORK/out"); transaction rolled back"
  fi
  grep -qx 'SG-XID same' "$WORK/out" || fail "transaction id changed during the dry run (something committed)"
  pass "one transaction from start to end (same transaction id), then rolled back"
  expected_n="$(wc -l <"$ROOT/supabase/tests/rls_test.expected")"
  got_n="$(wc -l <"$WORK/ids")"
  [ "$(sort "$WORK/ids" | uniq -d | wc -l)" = 0 ] || fail "duplicate check IDs in the output"
  if ! diff <(sort "$ROOT/supabase/tests/rls_test.expected") <(sort "$WORK/ids") >/dev/null; then
    fail "expected exactly $expected_n checks, got $got_n (missing: $(comm -23 <(sort "$ROOT/supabase/tests/rls_test.expected") <(sort "$WORK/ids") | head -5 | tr '\n' ' '); unexpected: $(comm -13 <(sort "$ROOT/supabase/tests/rls_test.expected") <(sort "$WORK/ids") | head -5 | tr '\n' ' '))"
  fi
  pass "dry run: ${#PENDING[@]} pending migration(s) + exactly the expected $expected_n SQL checks passed (JWT simulated via request.jwt.claim.sub)"
}

do_apply() {
  [ "${CONFIRM:-}" = "apply-pending-migrations" ] || fail "apply needs the confirmation text 'apply-pending-migrations'"
  do_status
  [ "$REAL_USERS" = 0 ] || fail "the project has $REAL_USERS non-synthetic account(s); applying is not allowed"
  do_verify
  if [ "${#PENDING[@]}" -eq 0 ]; then pass "nothing to apply"; return; fi
  qq -c "create schema if not exists supabase_migrations;
         create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
         create table if not exists supabase_migrations.sg_migration_checksums (
           version text primary key, name text not null, sha256 text not null check (sha256 ~ '^[0-9a-f]{64}\$'),
           applied_at timestamptz not null default now());" >/dev/null
  local n=0 f base v name sha
  for f in "${PENDING[@]}"; do
    base="$(basename "$f" .sql)"; v="${base:0:14}"; name="${base:15}"
    sha="$(grep -E "^[0-9a-f]{64}  $v  " "$ROOT/supabase/migrations/CHECKSUMS" | awk '{print $1}')"
    [[ "$v" =~ ^[0-9]{14}$ && "$name" =~ ^[a-z0-9_]+$ && "$sha" =~ ^[0-9a-f]{64}$ ]] || fail "unexpected migration metadata"
    if ! "${PSQL[@]}" -1 -f "$f" \
        -c "insert into supabase_migrations.schema_migrations (version, name) values ('$v', '$name')" \
        -c "insert into supabase_migrations.sg_migration_checksums (version, name, sha256) values ('$v', '$name', '$sha')" \
        >/dev/null 2>"$WORK/err"; then
      fail "applying $v failed: $(classify "$WORK/err"); this migration was rolled back, $n earlier one(s) stay applied"
    fi
    n=$((n + 1)); echo "  applied $v"
  done
  pass "applied $n migration(s) with checksum records"
  do_status
}

case "$TASK" in
  check) do_check ;;
  status) do_status ;;
  verify) do_status; do_verify ;;
  apply) do_apply ;;
  *) echo "usage: db.sh check|status|verify|apply" >&2; exit 2 ;;
esac
