#!/usr/bin/env node
/**
 * D02.1: read-only checks of the Supabase development project's HTTP APIs.
 * Runs in the manual "Supabase cloud (development)" workflow, from main only.
 *
 * Reads SUPABASE_URL, SUPABASE_PROJECT_REF, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY.
 * Creates and changes nothing.
 *
 * Log safety (audit A02-002): output is built only from fixed texts, HTTP status codes,
 * values matched against strict allow-patterns (versions, PostgREST/SQLSTATE codes) and
 * booleans. Response bodies, headers, exception messages and keys are never printed.
 * Redirects are never followed (a request carrying an API key must not be forwarded).
 *
 * Offline self-test (mock servers on 127.0.0.1): node scripts/cloud/check-api.mjs --self-test
 */
import crypto from "node:crypto";
import http from "node:http";
import fs from "node:fs";

/** Classify an API key without revealing it. */
export function classifyKey(key) {
  if (typeof key !== "string" || key.length === 0) return { kind: "missing" };
  if (/\s/.test(key)) return { kind: "invalid", reason: "contains whitespace" };
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))
    return { kind: "publishable" };
  if (/^sb_secret_[A-Za-z0-9_-]+$/.test(key)) return { kind: "secret" };
  const parts = key.split(".");
  if (parts.length === 3 && key.startsWith("eyJ")) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], "base64url").toString("utf8"),
      );
      return {
        kind: "legacy_jwt",
        role: typeof payload.role === "string" ? payload.role : null,
        ref: payload.ref ?? null,
        exp: payload.exp ?? null,
      };
    } catch {
      return { kind: "invalid", reason: "undecodable JWT" };
    }
  }
  return { kind: "invalid", reason: "unknown format" };
}

const SAFE_ROLE = (r) =>
  ["anon", "service_role", "authenticated"].includes(r) ? r : "other";

/** Is the key acceptable for the given purpose? Returns [ok, description]. */
export function checkKey(key, purpose, ref, nowSec = Date.now() / 1000) {
  const c = classifyKey(key);
  if (c.kind === "missing") return [false, "missing"];
  if (c.kind === "invalid") return [false, `invalid (${c.reason})`];
  if (purpose === "anon") {
    if (c.kind === "secret")
      return [false, "a SECRET key was stored as the anon key"];
    if (c.kind === "publishable")
      return [true, "publishable key (sb_publishable_…)"];
    if (c.role !== "anon")
      return [
        false,
        `legacy JWT with role=${SAFE_ROLE(c.role)} (expected anon)`,
      ];
  } else {
    if (c.kind === "publishable")
      return [false, "a publishable key was stored as the service-role key"];
    if (c.kind === "secret") return [true, "secret key (sb_secret_…)"];
    if (c.role !== "service_role")
      return [
        false,
        `legacy JWT with role=${SAFE_ROLE(c.role)} (expected service_role)`,
      ];
  }
  if (c.ref !== ref)
    return [false, "legacy JWT issued for a different project ref"];
  if (typeof c.exp === "number" && c.exp < nowSec)
    return [false, "legacy JWT expired"];
  return [true, `legacy JWT, role=${c.role}, ref matches`];
}

/**
 * Exact project URL: https://<ref>.supabase.co with no port, userinfo, path (other than "/"),
 * query or fragment. Checked on the raw string, not only after URL normalisation.
 */
export function checkUrl(url, ref) {
  if (typeof url !== "string" || !/^[a-z]{20}$/.test(ref ?? ""))
    return [false, "missing or invalid input"];
  if (!new RegExp(`^https://${ref}\\.supabase\\.co/?$`).test(url)) {
    let why = "must be exactly https://<project ref>.supabase.co";
    try {
      const u = new URL(url);
      if (u.protocol !== "https:") why = "not https";
      else if (u.username || u.password) why = "contains user info";
      else if (u.port) why = "contains a port";
      else if (u.search || url.includes("?")) why = "contains a query";
      else if (u.hash || url.includes("#")) why = "contains a fragment";
      else if (u.pathname !== "/") why = "contains a path";
      else if (u.hostname !== `${ref}.supabase.co`)
        why = "host does not match <project ref>.supabase.co";
    } catch {
      why = "not a valid URL";
    }
    return [false, why];
  }
  return [true, "https://<ref>.supabase.co, exact match"];
}

const VERSION_RE = /^v?\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const PGRST_CODE_RE = /^(PGRST\d{3}|[0-9A-Z]{5})$/;
const NET_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
  "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
]);

/** A fixed category for a thrown fetch error; never its message. */
export function errorCategory(e) {
  const code = e?.cause?.code ?? e?.code;
  if (e?.name === "TimeoutError" || e?.name === "AbortError") return "timeout";
  return NET_CODES.has(code) ? code : "network error";
}

function headersFor(key) {
  const h = { apikey: key, accept: "application/json" };
  // Legacy JWT keys are also sent as a bearer token; the new keys are not JWTs.
  if (classifyKey(key).kind === "legacy_jwt") h.authorization = `Bearer ${key}`;
  return h;
}

/** One request. Never follows redirects; returns { status, json } or { error }. */
export async function call(base, path, key, init = {}) {
  try {
    const res = await fetch(new URL(path, base), {
      ...init,
      redirect: "manual",
      headers: { ...headersFor(key), ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(15_000),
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
    return { error: errorCategory(e) };
  }
}

/** The checks. `opts.testBase` (self-test only) replaces the validated URL by a local mock. */
export async function runChecks(env, opts = {}) {
  const results = [];
  const record = (status, name, detail = "") =>
    results.push({ status, name, detail });
  const {
    SUPABASE_URL: url,
    SUPABASE_PROJECT_REF: ref,
    SUPABASE_ANON_KEY: anon,
    SUPABASE_SERVICE_ROLE_KEY: service,
  } = env;

  let base = url;
  let anonOk = true;
  let svcOk = true;
  if (opts.testBase) {
    base = opts.testBase;
  } else {
    if (!ref || !/^[a-z]{20}$/.test(ref))
      record(
        "FAIL",
        "project ref format",
        ref ? "expected 20 lowercase letters" : "missing",
      );
    else record("PASS", "project ref format", "20 lowercase letters");
    const [urlOk, urlInfo] = checkUrl(url, ref);
    record(urlOk ? "PASS" : "FAIL", "project URL", urlInfo);
    if (!urlOk) base = null;
    let info;
    [anonOk, info] = checkKey(anon, "anon", ref);
    record(anonOk ? "PASS" : "FAIL", "anon key", info);
    [svcOk, info] = checkKey(service, "service", ref);
    record(svcOk ? "PASS" : "FAIL", "service-role key", info);
  }
  if (anon && service && anon === service)
    record("FAIL", "keys differ", "anon and service-role keys are identical");
  if (!base || !anonOk) return results;

  const bad = (name, r) => {
    if (r.error) record("FAIL", name, `request failed: ${r.error}`);
    else if (r.redirect)
      record(
        "FAIL",
        name,
        `unexpected redirect HTTP ${r.status} (not followed)`,
      );
    else return false;
    return true;
  };

  const health = await call(base, "/auth/v1/health", anon);
  if (!bad("TLS + Auth API health", health)) {
    if (health.status === 200) {
      const v =
        typeof health.json?.version === "string" &&
        VERSION_RE.test(health.json.version)
          ? `, GoTrue ${health.json.version}`
          : "";
      record(
        "PASS",
        "TLS + Auth API health",
        `HTTP 200${v} (certificate verified by Node)`,
      );
    } else record("FAIL", "Auth API health", `HTTP ${health.status}`);
  }
  if (health.error) return results;

  const settings = await call(base, "/auth/v1/settings", anon);
  if (!bad("Auth settings", settings)) {
    if (
      settings.status === 200 &&
      settings.json &&
      typeof settings.json === "object"
    ) {
      const s = settings.json;
      const email = s.external?.email === true;
      record(
        "PASS",
        "Auth settings readable",
        `email provider=${email ? "on" : "off"}, signup=${s.disable_signup === true ? "disabled" : "enabled"}, autoconfirm=${s.mailer_autoconfirm === true ? "on" : "off"}`,
      );
      if (!email)
        record(
          "WARN",
          "email provider",
          "email sign-in is disabled in the project",
        );
    } else record("FAIL", "Auth settings", `HTTP ${settings.status}`);
  }

  // PostgREST reachability. 404 + PGRST202 (function not found) still proves PostgREST answers.
  const rpc = await call(base, "/rest/v1/rpc/current_app_role", anon, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  if (!bad("PostgREST", rpc)) {
    const code =
      typeof rpc.json?.code === "string" && PGRST_CODE_RE.test(rpc.json.code)
        ? rpc.json.code
        : null;
    if (rpc.status === 200) {
      const v =
        rpc.json === null
          ? "null"
          : ["learner", "reviewer", "admin"].includes(rpc.json)
            ? rpc.json
            : "other";
      record(
        "PASS",
        "PostgREST",
        `rpc current_app_role → HTTP 200, value for anon: ${v}`,
      );
    } else if (rpc.status === 404 && code === "PGRST202")
      record(
        "WARN",
        "PostgREST",
        "reachable; current_app_role() not present yet (migrations not applied)",
      );
    else
      record(
        "FAIL",
        "PostgREST",
        `HTTP ${rpc.status}${code ? `, ${code}` : ""}`,
      );
  }

  // Connectivity only: an empty answer is NOT evidence of RLS (see the rls-http task, A02-005).
  const prof = await call(base, "/rest/v1/profiles?select=id&limit=1", anon);
  if (!bad("anon request to profiles", prof)) {
    const rows = Array.isArray(prof.json) ? prof.json.length : null;
    if (prof.status === 200 && rows === 0)
      record(
        "INFO",
        "anon request to profiles",
        "HTTP 200, 0 rows (not proof of RLS by itself)",
      );
    else if ([401, 403].includes(prof.status))
      record("INFO", "anon request to profiles", `HTTP ${prof.status}`);
    else if (prof.status === 404)
      record(
        "INFO",
        "anon request to profiles",
        "table not exposed yet (migrations not applied)",
      );
    else
      record(
        "FAIL",
        "anon request to profiles",
        `HTTP ${prof.status}${rows ? `, ${rows} row(s) visible to anon` : ""}`,
      );
  }

  const adminAnon = await call(
    base,
    "/auth/v1/admin/users?page=1&per_page=1",
    anon,
  );
  if (!bad("Admin API rejects anon key", adminAnon)) {
    record(
      [401, 403].includes(adminAnon.status) ? "PASS" : "FAIL",
      "Admin API rejects anon key",
      `HTTP ${adminAnon.status}`,
    );
  }
  if (svcOk) {
    const admin = await call(
      base,
      "/auth/v1/admin/users?page=1&per_page=1",
      service,
    );
    if (!bad("Admin API accepts service-role key", admin)) {
      record(
        admin.status === 200 ? "PASS" : "FAIL",
        "Admin API accepts service-role key",
        `HTTP ${admin.status}`,
      );
    }
  }
  return results;
}

function print(results) {
  for (const r of results)
    console.log(
      `${r.status.padEnd(4)} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`,
    );
  const fail = results.filter((r) => r.status === "FAIL").length;
  const warn = results.filter((r) => r.status === "WARN").length;
  console.log(
    `\nAPI checks: ${results.filter((r) => r.status === "PASS").length} passed, ${warn} warnings, ${fail} failed`,
  );
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = [
      "### Supabase API checks",
      "",
      "| Result | Check | Detail |",
      "| --- | --- | --- |",
      ...results.map(
        (r) =>
          `| ${r.status} | ${r.name} | ${r.detail.replaceAll("|", "\\|")} |`,
      ),
    ];
    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      lines.join("\n") + "\n\n",
    );
  }
  return fail;
}

// ---------------------------------------------------------------------------
// Self-test (offline)
// ---------------------------------------------------------------------------
function listen(handler) {
  return new Promise((resolve) => {
    const s = http.createServer(handler);
    s.listen(0, "127.0.0.1", () => resolve(s));
  });
}

async function selfTest() {
  let passed = 0;
  let failed = 0;
  const t = (cond, name) => {
    if (cond) passed++;
    else {
      failed++;
      console.log(`  self-test failed: ${name}`);
    }
  };
  const ref = "abcdefghijklmnopqrst";
  const jwt = (p) =>
    `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(p)).toString("base64url")}.sig`;

  // URL strictness
  t(checkUrl(`https://${ref}.supabase.co`, ref)[0], "url exact");
  t(checkUrl(`https://${ref}.supabase.co/`, ref)[0], "url trailing slash");
  for (const u of [
    `https://${ref}.supabase.co/rest/v1`,
    `http://${ref}.supabase.co`,
    "https://other.supabase.co",
    `https://${ref}.supabase.co:443`,
    `https://${ref}.supabase.co:8443`,
    `https://user:pw@${ref}.supabase.co`,
    `https://${ref}.supabase.co?x=1`,
    `https://${ref}.supabase.co/?`,
    `https://${ref}.supabase.co#f`,
    `https://${ref}.supabase.co.evil.com`,
    `https://evil.com/${ref}.supabase.co`,
    ` https://${ref}.supabase.co`,
    `HTTPS://${ref}.SUPABASE.CO`,
    `https://${ref}.supabase.co/../`,
  ])
    t(!checkUrl(u, ref)[0], `url refused: ${u}`);

  // Keys
  t(checkKey("sb_publishable_x", "anon", ref)[0], "publishable as anon");
  t(!checkKey("sb_secret_x", "anon", ref)[0], "secret as anon refused");
  t(checkKey("sb_secret_x", "service", ref)[0], "secret as service");
  t(
    !checkKey("sb_publishable_x", "service", ref)[0],
    "publishable as service refused",
  );
  t(
    checkKey(jwt({ role: "anon", ref, exp: 9e9 }), "anon", ref)[0],
    "legacy anon",
  );
  t(
    !checkKey(jwt({ role: "service_role", ref, exp: 9e9 }), "anon", ref)[0],
    "legacy service as anon refused",
  );
  t(
    !checkKey(
      jwt({ role: "anon", ref: "zzzzzzzzzzzzzzzzzzzz", exp: 9e9 }),
      "anon",
      ref,
    )[0],
    "legacy wrong ref refused",
  );
  t(
    !checkKey(jwt({ role: "service_role", ref, exp: 1 }), "service", ref)[0],
    "legacy expired refused",
  );
  t(
    !checkKey("", "anon", ref)[0] &&
      !checkKey("sb_publishable_x\n", "anon", ref)[0],
    "empty/whitespace refused",
  );
  t(
    !checkKey(
      jwt({ role: "<b>sb_secret_LEAK</b>", ref }),
      "anon",
      ref,
    )[1].includes("LEAK"),
    "role text never echoed",
  );

  // Mock servers: B records anything forwarded to it; A misbehaves in every way.
  // Random per run, so no key-like literal is committed (the secret scanner stays strict).
  const SECRET_ANON = `sb_publishable_${crypto.randomBytes(16).toString("hex")}`;
  const SECRET_SVC = `sb_secret_${crypto.randomBytes(16).toString("hex")}`;
  let forwarded = 0;
  const B = await listen((req, res) => {
    forwarded++;
    res.end("{}");
  });
  const bUrl = `http://127.0.0.1:${B.address().port}/`;
  const A = await listen((req, res) => {
    const echo = JSON.stringify({
      headers: req.headers,
      key: req.headers.apikey,
    });
    const p = req.url;
    if (p.startsWith("/auth/v1/health"))
      return res
        .writeHead(200)
        .end(JSON.stringify({ version: `1.0.0 ${req.headers.apikey}`, echo }));
    if (p.startsWith("/auth/v1/settings"))
      return res
        .writeHead(200)
        .end(JSON.stringify({ external: { email: req.headers.apikey }, echo }));
    if (p.startsWith("/rest/v1/rpc"))
      return res
        .writeHead(400)
        .end(JSON.stringify({ code: req.headers.apikey, message: echo }));
    if (p.startsWith("/rest/v1/profiles"))
      return res.writeHead(500).end(`error near ${req.headers.apikey}`);
    if (p.startsWith("/auth/v1/admin"))
      return res.writeHead(307, { location: `${bUrl}steal` }).end();
    res.writeHead(404).end(echo);
  });
  const aUrl = `http://127.0.0.1:${A.address().port}/`;

  const direct = await call(aUrl, "/auth/v1/admin/users", SECRET_SVC);
  t(
    direct.redirect === true && direct.status === 307,
    "redirect detected, not followed",
  );
  const env = {
    SUPABASE_URL: "x",
    SUPABASE_PROJECT_REF: ref,
    SUPABASE_ANON_KEY: SECRET_ANON,
    SUPABASE_SERVICE_ROLE_KEY: SECRET_SVC,
  };
  const results = await runChecks(env, { testBase: aUrl });
  t(forwarded === 0, "no request ever reached the redirect target");
  t(
    results.some(
      (r) =>
        r.name.startsWith("Admin API") &&
        r.status === "FAIL" &&
        r.detail.includes("redirect"),
    ),
    "redirect reported as FAIL",
  );
  const text = JSON.stringify(results);
  const fragments = [SECRET_ANON, SECRET_SVC].flatMap((s) =>
    Array.from({ length: s.length - 7 }, (_, i) => s.slice(i, i + 8)),
  );
  t(
    !fragments.some((f) => text.includes(f)),
    "no 8-character fragment of any key appears in the output",
  );
  t(
    !text.includes("headers") && !text.includes("error near"),
    "response bodies never printed",
  );
  t(
    results.some(
      (r) =>
        r.name === "PostgREST" &&
        r.status === "FAIL" &&
        /HTTP 400$/.test(r.detail),
    ),
    "unsafe error code dropped, status kept",
  );

  // Network errors: category only.
  const closedPort = B.address().port;
  await new Promise((r) => B.close(r));
  const neterr = await call(
    `http://127.0.0.1:${closedPort}/`,
    "/x",
    SECRET_ANON,
  );
  t(neterr.error === "ECONNREFUSED", "network error reduced to a category");
  t(
    errorCategory(new Error(`boom ${SECRET_SVC}`)) === "network error",
    "exception message never used",
  );
  await new Promise((r) => A.close(r));

  console.log(`self-test: ${passed}/${passed + failed} passed`);
  process.exitCode = failed ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes("--self-test")) {
    selfTest().catch((e) => {
      console.log(`self-test crashed: ${e?.name ?? "error"}`);
      process.exitCode = 1;
    });
  } else {
    runChecks(process.env)
      .then((results) => {
        process.exitCode = print(results) > 0 ? 1 : 0;
      })
      .catch((e) => {
        console.log(`FAIL unexpected error — ${e?.name ?? "error"}`);
        process.exitCode = 1;
      });
  }
}
