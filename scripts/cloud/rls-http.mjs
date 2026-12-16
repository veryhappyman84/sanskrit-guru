#!/usr/bin/env node
/**
 * A02-005: real HTTP tests of Supabase Auth + PostgREST + RLS on the development project.
 * Unlike supabase/tests/rls_test.sql (JWT simulated with request.jwt.claim.sub), these
 * requests use real accounts, real Auth-issued JWTs and the real API gateway.
 *
 * Creates two synthetic accounts (sg-rls-<run>-a/b@example.com, random passwords that are
 * never printed), gives both a profile row (so the tables are NOT empty), checks what anon,
 * user A, user B and the service role can and cannot read or change, then deletes the
 * accounts (profiles cascade) and verifies that nothing is left. Output: check IDs, HTTP
 * status codes and fixed texts only (same rules as check-api.mjs).
 *
 * Requires the migrations to be applied. Run from the manual workflow (task rls-http).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import { checkKey, checkUrl, errorCategory } from "./check-api.mjs";

const results = [];
const rec = (ok, id, text, detail = "") => {
  results.push({ ok, id, text, detail });
  console.log(
    `${ok ? "PASS" : "FAIL"} ${id} ${text}${detail ? ` — ${detail}` : ""}`,
  );
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function makeClient(base, apikey) {
  return async function req(
    path,
    { method = "GET", bearer, body, prefer, key = apikey } = {},
  ) {
    const headers = { apikey: key, accept: "application/json" };
    if (bearer) headers.authorization = `Bearer ${bearer}`;
    else if (key.startsWith("eyJ")) headers.authorization = `Bearer ${key}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    if (prefer) headers.prefer = prefer;
    try {
      const res = await fetch(new URL(path, base), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "manual",
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status >= 300 && res.status < 400)
        return { status: res.status, redirect: true, json: null };
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      return { status: res.status, json };
    } catch (e) {
      return { status: 0, error: errorCategory(e), json: null };
    }
  };
}

const st = (r) =>
  r.error
    ? r.error
    : r.redirect
      ? `redirect ${r.status} (not followed)`
      : `HTTP ${r.status}`;
const rows = (r) => (Array.isArray(r.json) ? r.json : null);

async function main() {
  const {
    SUPABASE_URL: url,
    SUPABASE_PROJECT_REF: ref,
    SUPABASE_ANON_KEY: anon,
    SUPABASE_SERVICE_ROLE_KEY: service,
  } = process.env;
  if (
    !checkUrl(url, ref)[0] ||
    !checkKey(anon, "anon", ref)[0] ||
    !checkKey(service, "service", ref)[0]
  ) {
    rec(
      false,
      "H-00",
      "configuration",
      "URL or keys invalid (run task check for details)",
    );
    return;
  }
  const req = makeClient(url, anon);
  const svc = (path, o = {}) =>
    req(path, {
      ...o,
      key: service,
      bearer: service.startsWith("eyJ") ? service : undefined,
    });
  const run = crypto.randomBytes(4).toString("hex");
  const users = {};

  // Leftovers from an interrupted earlier run are removed first (synthetic accounts only).
  const list = await svc("/auth/v1/admin/users?page=1&per_page=200");
  let leftovers = 0;
  for (const u of list.json?.users ?? []) {
    if (
      typeof u.email === "string" &&
      /^sg-rls-[0-9a-f]{8}-[ab]@example\.com$/.test(u.email) &&
      UUID_RE.test(u.id)
    ) {
      await svc(`/auth/v1/admin/users/${u.id}`, { method: "DELETE" });
      leftovers++;
    }
  }
  rec(
    list.status === 200,
    "H-00",
    "admin user list",
    `${st(list)}; removed ${leftovers} leftover synthetic account(s)`,
  );

  try {
    for (const who of ["a", "b"]) {
      const email = `sg-rls-${run}-${who}@example.com`;
      const password = crypto.randomBytes(24).toString("base64url");
      const c = await svc("/auth/v1/admin/users", {
        method: "POST",
        body: { email, password, email_confirm: true },
      });
      const id = c.json?.id;
      if (c.status !== 200 || !UUID_RE.test(id ?? "")) {
        rec(
          false,
          `H-01${who}`,
          `create synthetic account ${who.toUpperCase()}`,
          st(c),
        );
        return;
      }
      const s = await req("/auth/v1/token?grant_type=password", {
        method: "POST",
        body: { email, password },
      });
      const token = s.json?.access_token;
      if (
        s.status !== 200 ||
        typeof token !== "string" ||
        token.split(".").length !== 3
      ) {
        rec(
          false,
          `H-01${who}`,
          `sign in as ${who.toUpperCase()} (real Auth JWT)`,
          st(s),
        );
        users[who] = { id };
        return;
      }
      users[who] = { id, token };
      rec(
        true,
        `H-01${who}`,
        `synthetic account ${who.toUpperCase()} created and signed in (real Auth JWT)`,
      );
    }
    const A = users.a;
    const B = users.b;
    const asA = (p, o = {}) => req(p, { ...o, bearer: A.token });
    const asB = (p, o = {}) => req(p, { ...o, bearer: B.token });

    // Before B has a profile: A must not be able to create one for B's id (RLS WITH CHECK).
    const other = await asA("/rest/v1/profiles", {
      method: "POST",
      body: { id: B.id, display_name: "x" },
      prefer: "return=minimal",
    });
    rec(
      [401, 403].includes(other.status),
      "H-11",
      "A cannot create a profile for another user's id",
      st(other),
    );

    // Real rows: both users create their own profile, so the checks below run on non-empty data.
    for (const [who, u, as] of [
      ["A", A, asA],
      ["B", B, asB],
    ]) {
      const r = await as("/rest/v1/profiles", {
        method: "POST",
        body: { id: u.id, display_name: `Test ${who}` },
        prefer: "return=minimal",
      });
      rec(
        r.status === 201,
        `H-02${who.toLowerCase()}`,
        `${who} creates own profile`,
        st(r),
      );
    }
    const all = await svc(
      `/rest/v1/profiles?select=id&id=in.(${A.id},${B.id})`,
    );
    rec(
      rows(all)?.length === 2,
      "H-03",
      "service role sees both test profiles (tables are not empty)",
      `${st(all)}, ${rows(all)?.length ?? "?"} row(s)`,
    );

    const ownA = await asA("/rest/v1/profiles?select=id,role");
    rec(
      rows(ownA)?.length === 1 &&
        rows(ownA)[0].id === A.id &&
        rows(ownA)[0].role === "learner",
      "H-04",
      "A sees exactly its own profile (role learner)",
      `${st(ownA)}, ${rows(ownA)?.length ?? "?"} row(s)`,
    );
    const bByA = await asA(`/rest/v1/profiles?select=id&id=eq.${B.id}`);
    rec(
      rows(bByA)?.length === 0,
      "H-05",
      "A cannot read B's profile",
      `${st(bByA)}, ${rows(bByA)?.length ?? "?"} row(s)`,
    );
    const anonRead = await req(
      `/rest/v1/profiles?select=id&id=in.(${A.id},${B.id})`,
    );
    rec(
      rows(anonRead)?.length === 0 || [401, 403].includes(anonRead.status),
      "H-06",
      "anon cannot read profiles that exist",
      `${st(anonRead)}, ${rows(anonRead)?.length ?? "-"} row(s)`,
    );

    const upd = await asA(`/rest/v1/profiles?id=eq.${B.id}`, {
      method: "PATCH",
      body: { display_name: "hijacked" },
      prefer: "return=representation",
    });
    const delB = await asA(`/rest/v1/profiles?id=eq.${B.id}`, {
      method: "DELETE",
      prefer: "return=representation",
    });
    const bAfter = await svc(
      `/rest/v1/profiles?select=display_name&id=eq.${B.id}`,
    );
    rec(
      (rows(upd)?.length === 0 || [401, 403].includes(upd.status)) &&
        rows(bAfter)?.length === 1 &&
        rows(bAfter)[0].display_name === "Test B",
      "H-07",
      "A cannot change B's profile",
      `${st(upd)}; B unchanged per service role`,
    );
    rec(
      (rows(delB)?.length === 0 || [401, 403].includes(delB.status)) &&
        rows(bAfter)?.length === 1,
      "H-08",
      "A cannot delete B's profile",
      st(delB),
    );

    const esc = await asA(`/rest/v1/profiles?id=eq.${A.id}`, {
      method: "PATCH",
      body: { role: "admin" },
      prefer: "return=representation",
    });
    const aRole = await svc(`/rest/v1/profiles?select=role&id=eq.${A.id}`);
    rec(
      [401, 403].includes(esc.status) && rows(aRole)?.[0]?.role === "learner",
      "H-09",
      "A cannot raise its own role to admin",
      `${st(esc)}; role still learner per service role`,
    );
    const escRev = await asA(`/rest/v1/profiles?id=eq.${A.id}`, {
      method: "PATCH",
      body: { role: "reviewer" },
    });
    rec(
      [401, 403].includes(escRev.status),
      "H-10",
      "A cannot make itself reviewer",
      st(escRev),
    );
    const ownName = await asA(`/rest/v1/profiles?id=eq.${A.id}`, {
      method: "PATCH",
      body: { display_name: "Renamed A" },
      prefer: "return=representation",
    });
    rec(
      ownName.status === 200 && rows(ownName)?.length === 1,
      "H-12",
      "A can change its own display name (positive control)",
      st(ownName),
    );

    const role = await asA("/rest/v1/rpc/current_app_role", {
      method: "POST",
      body: {},
    });
    rec(
      role.status === 200 && role.json === "learner",
      "H-13",
      "current_app_role() for A returns learner",
      st(role),
    );
    for (const [i, fn, body] of [
      ["H-14", "content_editors", { p_kind: "lesson", p_id: A.id }],
      ["H-15", "role_of", { uid: B.id }],
      ["H-16", "is_privileged", {}],
      ["H-17", "record_revision", {}],
    ]) {
      const r = await asA(`/rest/v1/rpc/${fn}`, { method: "POST", body });
      rec(
        r.status !== 200 && r.status !== 0,
        i,
        `internal function ${fn}() is not callable by a user`,
        st(r),
      );
    }
    // Revision history isolation needs revision rows, which only an attributed server write can
    // create (SUPA-002). Until then it is covered by the SQL tests with fixtures (rls_test.sql).

    const parts = A.token.split(".");
    const forged = `${parts[0]}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(parts[1], "base64url")), sub: B.id })).toString("base64url")}.${parts[2]}`;
    const f = await req("/rest/v1/profiles?select=id", { bearer: forged });
    rec(
      [401, 403].includes(f.status),
      "H-19",
      "a JWT with a forged subject is rejected",
      st(f),
    );
    const anonAdmin = await req("/auth/v1/admin/users?page=1&per_page=1");
    rec(
      [401, 403].includes(anonAdmin.status),
      "H-20",
      "Admin API refuses the anon key",
      st(anonAdmin),
    );
    const userAdmin = await asA("/auth/v1/admin/users?page=1&per_page=1");
    rec(
      [401, 403].includes(userAdmin.status),
      "H-21",
      "Admin API refuses a user's JWT",
      st(userAdmin),
    );
  } finally {
    let deleted = 0;
    for (const u of Object.values(users)) {
      if (u?.id) {
        const d = await svc(`/auth/v1/admin/users/${u.id}`, {
          method: "DELETE",
        });
        if (d.status === 200) deleted++;
      }
    }
    const ids = Object.values(users)
      .map((u) => u.id)
      .filter(Boolean);
    if (ids.length) {
      const left = await svc(
        `/rest/v1/profiles?select=id&id=in.(${ids.join(",")})`,
      );
      const gone = await Promise.all(
        ids.map((id) => svc(`/auth/v1/admin/users/${id}`)),
      );
      rec(
        deleted === ids.length &&
          rows(left)?.length === 0 &&
          gone.every((g) => g.status === 404),
        "H-99",
        "cleanup: synthetic accounts deleted, their profiles removed by cascade",
        `${deleted}/${ids.length} deleted, ${rows(left)?.length ?? "?"} profile row(s) left`,
      );
    }
  }
}

main()
  .catch((e) => rec(false, "H-XX", "unexpected error", e?.name ?? "error"))
  .finally(() => {
    const failed = results.filter((r) => !r.ok).length;
    console.log(
      `\nHTTP RLS checks (real Auth JWT + PostgREST): ${results.length - failed} passed, ${failed} failed`,
    );
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        [
          "### HTTP RLS checks (real Auth + PostgREST)",
          "",
          "| Result | ID | Check | Detail |",
          "| --- | --- | --- | --- |",
          ...results.map(
            (r) =>
              `| ${r.ok ? "PASS" : "FAIL"} | ${r.id} | ${r.text} | ${r.detail} |`,
          ),
        ].join("\n") + "\n\n",
      );
    }
    process.exitCode = failed ? 1 : 0;
  });
