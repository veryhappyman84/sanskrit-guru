#!/usr/bin/env bash
# A02-003 / A02-004 checks for every pull request (part of the required DB job):
#   1. supabase/migrations/CHECKSUMS matches the migration files exactly (SHA-256).
#   2. Migrations already listed on main are unchanged (append-only history):
#      every line of main's CHECKSUMS must still be present, unchanged.
#   3. New versions sort after every version on main.
#   4. No migration or included test file can end or escape a transaction.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
LIB="python3 -I scripts/cloud/cloudlib.py"

expected="$($LIB checksums supabase/migrations/*.sql)"
if [ "$expected" != "$(cat supabase/migrations/CHECKSUMS)" ]; then
  echo "FAIL supabase/migrations/CHECKSUMS does not match the migration files." >&2
  echo "     Regenerate it for NEW files only: python3 scripts/cloud/cloudlib.py checksums supabase/migrations/*.sql > supabase/migrations/CHECKSUMS" >&2
  diff <(echo "$expected") supabase/migrations/CHECKSUMS >&2 || true
  exit 1
fi
echo "PASS CHECKSUMS matches $(echo "$expected" | wc -l) migration files"

BASE_REF="${BASE_REF:-origin/main}"
if git rev-parse --verify -q "$BASE_REF" >/dev/null && git cat-file -e "$BASE_REF:supabase/migrations/CHECKSUMS" 2>/dev/null; then
  base="$(git show "$BASE_REF:supabase/migrations/CHECKSUMS")"
  while IFS= read -r l; do
    [ -z "$l" ] && continue
    grep -qxF "$l" supabase/migrations/CHECKSUMS || { echo "FAIL migration changed or removed compared to $BASE_REF: $(echo "$l" | awk '{print $2"_"$3}')" >&2; exit 1; }
  done <<<"$base"
  last_base="$(echo "$base" | awk '{print $2}' | sort | tail -1)"
  for v in $(awk '{print $2}' supabase/migrations/CHECKSUMS); do
    if ! grep -q "  $v  " <<<"$base" && [[ "$v" < "$last_base" || "$v" == "$last_base" ]]; then
      echo "FAIL new migration $v does not sort after the latest version on $BASE_REF ($last_base)" >&2; exit 1
    fi
  done
  echo "PASS migrations on $BASE_REF are unchanged; new versions sort after them"
else
  echo "INFO $BASE_REF has no CHECKSUMS yet (first introduction); append-only check starts with the next PR"
fi

$LIB scan supabase/migrations/*.sql supabase/tests/rls_test.sql
echo "PASS no transaction-control or escaping statements in migrations and rls_test.sql"
