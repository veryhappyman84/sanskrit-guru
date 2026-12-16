#!/usr/bin/env python3
"""
Helpers for the Supabase cloud workflow (D02.1, audit A02-001…A02-004). Standard library only.

  cloudlib.py conninfo OUTDIR     A02-001: validate SUPABASE_DB_URL strictly and write
                                  OUTDIR/conninfo (keyword form, sslmode=verify-full) and
                                  OUTDIR/pgpass (0600). The password never reaches argv or stdout.
  cloudlib.py scan FILE...        A02-003: refuse SQL that could end or escape the outer
                                  transaction (BEGIN/COMMIT/ROLLBACK/…, CONCURRENTLY, VACUUM,
                                  procedures, dblink, psql meta-commands other than \\set/\\echo/\\o).
  cloudlib.py checksums FILE...   A02-004: print "<sha256>  <version>  <name>" per migration.
  cloudlib.py self-test           offline tests of all of the above.

Errors are printed as fixed category strings only (never the URL, host, user or password).
"""
import hashlib
import os
import re
import stat
import sys
import tempfile
import urllib.parse as up

REF_RE = re.compile(r"^[a-z]{20}$")
POOLER_HOST_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*\.pooler\.supabase\.com$")
MIGRATION_RE = re.compile(r"^(\d{14})_([a-z0-9_]+)\.sql$")


class Refused(Exception):
    """A validation failure; the message is a fixed, non-sensitive category."""


# ---------------------------------------------------------------------------
# A02-001: connection parameters
# ---------------------------------------------------------------------------
def parse_db_url(url: str, ref: str):
    if not REF_RE.match(ref or ""):
        raise Refused("project ref has an invalid format")
    if not url or any(c.isspace() for c in url):
        raise Refused("DB URL is empty or contains whitespace")
    try:
        p = up.urlsplit(url)
        port = p.port
    except ValueError:
        raise Refused("DB URL cannot be parsed")
    if p.scheme not in ("postgres", "postgresql"):
        raise Refused("DB URL scheme must be postgres:// or postgresql://")
    if p.fragment:
        raise Refused("DB URL must not have a fragment")
    # Only sslmode is tolerated in the query, and only a value that is not weaker than verify-full.
    params = up.parse_qsl(p.query, keep_blank_values=True)
    for k, v in params:
        if k != "sslmode":
            raise Refused("DB URL has connection parameters other than sslmode (refused: they could weaken or redirect the connection)")
        if v != "verify-full":
            raise Refused("DB URL sets sslmode to something other than verify-full")
    host = p.hostname or ""
    if "," in (p.netloc or ""):
        raise Refused("DB URL lists several hosts")
    if not POOLER_HOST_RE.match(host):
        raise Refused("DB host is not a Supabase pooler host (*.pooler.supabase.com)")
    if port != 5432:
        raise Refused("DB port must be 5432 (Session Pooler)")
    if p.path != "/postgres":
        raise Refused("database name must be postgres")
    user = up.unquote(p.username or "")
    if user != f"postgres.{ref}":
        raise Refused("DB user must be postgres.<project ref>")
    password = up.unquote(p.password or "")
    if not password:
        raise Refused("DB URL has no password")
    if any(c in password for c in "\n\r\0"):
        raise Refused("DB password contains control characters")
    return {"host": host, "port": port, "dbname": "postgres", "user": user, "password": password}


def pgpass_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace(":", "\\:")


def write_conninfo(outdir: str, url: str, ref: str, ca_file: str):
    c = parse_db_url(url, ref)
    if not ca_file or not os.path.isfile(ca_file) or os.path.getsize(ca_file) == 0:
        raise Refused("no CA certificate file")
    os.makedirs(outdir, exist_ok=True)
    pgpass = os.path.join(outdir, "pgpass")
    fd = os.open(pgpass, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(":".join(pgpass_escape(x) for x in (c["host"], str(c["port"]), c["dbname"], c["user"], c["password"])) + "\n")
    os.chmod(pgpass, stat.S_IRUSR | stat.S_IWUSR)
    # Keyword form: every value is validated above and contains no spaces or quotes.
    conninfo = (
        f"host={c['host']} port={c['port']} dbname={c['dbname']} user={c['user']} "
        f"sslmode=verify-full sslrootcert={ca_file} sslsni=1 ssl_min_protocol_version=TLSv1.2 "
        f"connect_timeout=15 application_name=sanskrit-guru-cloud-check"
    )
    for part in conninfo.split():
        if "'" in part or "\\" in part:
            raise Refused("unexpected character in connection parameters")
    with open(os.path.join(outdir, "conninfo"), "w") as f:
        f.write(conninfo)


# ---------------------------------------------------------------------------
# A02-003: SQL scanner
# ---------------------------------------------------------------------------
FORBIDDEN_FIRST = {
    "begin": "BEGIN", "start": "START TRANSACTION", "commit": "COMMIT", "end": "END", "rollback": "ROLLBACK",
    "abort": "ABORT", "savepoint": "SAVEPOINT", "release": "RELEASE", "prepare": "PREPARE TRANSACTION",
    "vacuum": "VACUUM", "checkpoint": "CHECKPOINT", "call": "CALL", "copy": "COPY", "listen": "LISTEN",
    "notify": "NOTIFY", "reindex": "REINDEX", "cluster": "CLUSTER", "discard": "DISCARD", "load": "LOAD",
}
FORBIDDEN_ANYWHERE = [
    (re.compile(r"\bconcurrently\b"), "CONCURRENTLY"),
    (re.compile(r"\bcreate\s+(or\s+replace\s+)?procedure\b"), "CREATE PROCEDURE"),
    (re.compile(r"\b(create|drop|alter)\s+database\b"), "CREATE/ALTER/DROP DATABASE"),
    (re.compile(r"\balter\s+system\b"), "ALTER SYSTEM"),
    (re.compile(r"\bdblink\w*\s*\("), "dblink"),
    (re.compile(r"\bpg_background\w*\s*\("), "pg_background"),
    (re.compile(r"\bset\s+(session\s+)?(transaction|session\s+characteristics)\b"), "SET TRANSACTION"),
    (re.compile(r"\bdrop\s+(schema|table|owned)\b"), "DROP SCHEMA/TABLE/OWNED"),
    (re.compile(r"\btruncate\b"), "TRUNCATE"),
]
ALLOWED_META = re.compile(r"^\\(set\s+\S+(\s+.*)?|echo(\s.*)?|o(\s+/dev/null)?)\s*$")


def split_sql(text: str):
    """Yield (kind, text, line) where kind is 'stmt' (top-level SQL, comments and
    literals blanked) or 'meta' (a psql backslash command)."""
    i, n, line = 0, len(text), 1
    buf, start_line, at_line_start = [], 1, True
    while i < n:
        ch = text[i]
        if at_line_start and ch == "\\" and not "".join(buf).strip():
            j = text.find("\n", i)
            j = n if j < 0 else j
            yield ("meta", text[i:j].rstrip(), line)
            i = j
            continue
        if ch == "\n":
            line += 1
            at_line_start = True
            buf.append(ch)
            i += 1
            continue
        if ch in " \t\r":
            buf.append(ch)
            i += 1
            continue
        at_line_start = False
        if text.startswith("--", i):
            j = text.find("\n", i)
            i = n if j < 0 else j
            continue
        if text.startswith("/*", i):
            depth, i = 1, i + 2
            while i < n and depth:
                if text.startswith("/*", i):
                    depth, i = depth + 1, i + 2
                elif text.startswith("*/", i):
                    depth, i = depth - 1, i + 2
                else:
                    line += text[i] == "\n"
                    i += 1
            buf.append(" ")
            continue
        if ch == "'" or (ch in "eE" and i + 1 < n and text[i + 1] == "'"):
            i += 1 if ch == "'" else 2
            while i < n:
                if text[i] == "\\" and ch in "eE":
                    i += 2
                    continue
                if text[i] == "'":
                    if i + 1 < n and text[i + 1] == "'":
                        i += 2
                        continue
                    i += 1
                    break
                line += text[i] == "\n"
                i += 1
            buf.append("''")
            continue
        if ch == '"':
            j = text.find('"', i + 1)
            j = n - 1 if j < 0 else j
            buf.append(text[i : j + 1])
            i = j + 1
            continue
        m = re.match(r"\$([A-Za-z_][A-Za-z0-9_]*)?\$", text[i:])
        if m:
            tag = m.group(0)
            j = text.find(tag, i + len(tag))
            j = n if j < 0 else j
            line += text.count("\n", i, j)
            buf.append(" $body$ ")
            i = j + len(tag)
            continue
        if ch == ";":
            stmt = "".join(buf).strip()
            if stmt:
                yield ("stmt", stmt, start_line)
            buf = []
            i += 1
            start_line = line
            continue
        if not "".join(buf).strip():
            start_line = line
        buf.append(ch)
        i += 1
    stmt = "".join(buf).strip()
    if stmt:
        yield ("stmt", stmt, start_line)


def scan_sql(text: str):
    """Return a list of problems ('line N: CATEGORY')."""
    problems = []
    for kind, s, line in split_sql(text):
        if kind == "meta":
            if re.match(r"^\\set\s+(AUTOCOMMIT|ON_ERROR_STOP\s+(off|0|false))\b", s, re.I) or re.match(r"^\\set\s+ON_ERROR_STOP\s*$", s, re.I):
                problems.append(f"line {line}: psql setting {s}")
                continue
            if not ALLOWED_META.match(s):
                problems.append(f"line {line}: psql meta-command {s.split()[0]}")
            continue
        low = re.sub(r"\s+", " ", s.lower())
        first = low.split(" ", 1)[0]
        if first in FORBIDDEN_FIRST:
            # "end" and "begin" only matter as top-level statements; bodies are blanked as $body$.
            problems.append(f"line {line}: {FORBIDDEN_FIRST[first]}")
            continue
        for rx, label in FORBIDDEN_ANYWHERE:
            if rx.search(low):
                problems.append(f"line {line}: {label}")
    return problems


# ---------------------------------------------------------------------------
# A02-004: checksums
# ---------------------------------------------------------------------------
def checksum_lines(paths):
    out = []
    for p in sorted(paths):
        name = os.path.basename(p)
        m = MIGRATION_RE.match(name)
        if not m:
            raise Refused(f"unexpected migration file name: {name}")
        with open(p, "rb") as f:
            out.append(f"{hashlib.sha256(f.read()).hexdigest()}  {m.group(1)}  {m.group(2)}")
    return out


# ---------------------------------------------------------------------------
# Self-test
# ---------------------------------------------------------------------------
def self_test():
    ref = "abcdefghijklmnopqrst"
    good = f"postgresql://postgres.{ref}:p%40ss:w0rd@aws-0-us-east-1.pooler.supabase.com:5432/postgres"
    cases_ok = [good, good + "?sslmode=verify-full", good.replace("postgresql", "postgres")]
    cases_bad = [
        good + "?sslmode=require", good + "?sslmode=disable", good + "?sslmode=verify-ca",
        good + "?sslrootcert=/tmp/x", good + "?host=evil.example.com", good + "?options=-c%20x",
        good + "&sslmode=verify-full", good + "#frag", good.replace(":5432", ":6543"),
        good.replace("aws-0-us-east-1.pooler.supabase.com", "evil.example.com"),
        good.replace("aws-0-us-east-1.pooler.supabase.com", "db.abcdefghijklmnopqrst.supabase.co"),
        good.replace("/postgres", "/other"), good.replace(f"postgres.{ref}", "postgres"),
        good.replace(":p%40ss:w0rd@", "@"), "http://x", "", good + " ",
        f"postgresql://postgres.{ref}:pw@a.pooler.supabase.com:5432,b.pooler.supabase.com:5432/postgres",
    ]
    failures = 0
    for u in cases_ok:
        try:
            c = parse_db_url(u, ref)
            assert c["password"] in ("p@ss:w0rd",), "password decode"
        except Exception as e:  # noqa
            failures += 1
            print(f"  expected OK: case {cases_ok.index(u)} ({type(e).__name__})")
    for u in cases_bad:
        try:
            parse_db_url(u, ref)
            failures += 1
            print(f"  expected refusal: case {cases_bad.index(u)}")
        except Refused as e:
            # Category text must never contain the URL, host, user or password.
            for secret in ("p@ss", "w0rd", "evil.example.com", ref, "us-east-1"):
                if secret in str(e):
                    failures += 1
                    print(f"  category leaks a value: case {cases_bad.index(u)}")
    with tempfile.TemporaryDirectory() as d:
        ca = os.path.join(d, "ca.crt")
        open(ca, "w").write("-----BEGIN CERTIFICATE-----\nX\n-----END CERTIFICATE-----\n")
        write_conninfo(os.path.join(d, "out"), good, ref, ca)
        ci = open(os.path.join(d, "out", "conninfo")).read()
        mode = stat.S_IMODE(os.stat(os.path.join(d, "out", "pgpass")).st_mode)
        if "w0rd" in ci or "sslmode=verify-full" not in ci or f"sslrootcert={ca}" not in ci or mode != 0o600:
            failures += 1
            print("  conninfo/pgpass wrong")
        if open(os.path.join(d, "out", "pgpass")).read().strip().split(":", 4)[-1] != "p@ss\\:w0rd":
            failures += 1
            print("  pgpass escaping wrong")
        try:
            write_conninfo(os.path.join(d, "out2"), good, ref, os.path.join(d, "missing.crt"))
            failures += 1
            print("  missing CA accepted")
        except Refused:
            pass

    sql_ok = """
-- comment with commit;
create function f() returns void language plpgsql as $$ begin commit; end $$;
do $x$ begin rollback; end $x$;
select 'begin; commit;';
create table t (id int); /* rollback; */
\\set A '''x'''
\\echo hello
\\o /dev/null
\\o
"""
    sql_bad = {
        "commit;": "COMMIT", "begin;": "BEGIN", "BEGIN TRANSACTION;": "BEGIN", "start transaction;": "START",
        "rollback;": "ROLLBACK", "end;": "END", "abort;": "ABORT", "savepoint s;": "SAVEPOINT",
        "prepare transaction 'x';": "PREPARE", "vacuum;": "VACUUM", "create index concurrently i on t (x);": "CONCURRENTLY",
        "create procedure p() language sql as $$ select 1 $$;": "PROCEDURE", "call p();": "CALL",
        "select dblink_exec('x');": "dblink", "\\c other": "meta", "\\! rm -rf /": "meta", "\\i other.sql": "meta",
        "\\o /tmp/file": "meta", "drop table x;": "DROP", "drop schema s cascade;": "DROP", "truncate t;": "TRUNCATE",
        "create database x;": "DATABASE", "alter system set x = 1;": "ALTER SYSTEM",
        "set session characteristics as transaction read write;": "SET TRANSACTION", "copy t from program 'x';": "COPY",
        "  Commit  ;": "COMMIT", "select 1; commit": "COMMIT", "\\set AUTOCOMMIT on": "AUTOCOMMIT",
        "\\set ON_ERROR_STOP off": "ON_ERROR_STOP",
    }
    if scan_sql(sql_ok):
        failures += 1
        print(f"  false positives: {scan_sql(sql_ok)}")
    for s, label in sql_bad.items():
        if not scan_sql(s):
            failures += 1
            print(f"  not detected: {label}")
    total = len(cases_ok) + len(cases_bad) + 4 + 1 + len(sql_bad)
    print(f"cloudlib self-test: {total - failures}/{total} passed")
    return 1 if failures else 0


def main(argv):
    try:
        if len(argv) >= 2 and argv[1] == "conninfo" and len(argv) == 3:
            write_conninfo(argv[2], os.environ.get("SUPABASE_DB_URL", ""), os.environ.get("SUPABASE_PROJECT_REF", ""),
                           os.environ.get("SG_CA_FILE", ""))
            return 0
        if len(argv) >= 3 and argv[1] == "scan":
            bad = 0
            for p in argv[2:]:
                for prob in scan_sql(open(p, encoding="utf-8").read()):
                    print(f"{os.path.basename(p)}: {prob}")
                    bad += 1
            return 1 if bad else 0
        if len(argv) >= 3 and argv[1] == "checksums":
            print("\n".join(checksum_lines(argv[2:])))
            return 0
        if len(argv) == 2 and argv[1] == "self-test":
            return self_test()
    except Refused as e:
        print(f"REFUSED: {e}", file=sys.stderr)
        return 3
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
