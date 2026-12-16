#!/usr/bin/env node
/**
 * D02.1: read-only checks of the Supabase development project's HTTP APIs.
 * Runs in the manual "Supabase cloud (development)" workflow, from main only.
 *
 * Reads SUPABASE_URL, SUPABASE_PROJECT_REF, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY
 * from the environment. Never prints a secret or anything derived from one beyond its
 * kind (e.g. "publishable key", "legacy JWT, role=anon"). Creates and changes nothing.
 * Exit code 1 when any check fails.
 *
 * Self-test without network: node scripts/cloud/check-api.mjs --self-test
 */

const results = [];
const record = (status, name, detail = "") => {
  results.push({ status, name, detail });
  console.log(`${status.padEnd(4)} ${name}${detail ? ` — ${detail}` : ""}`);
};

/** Classify an API key without revealing it. */
export function classifyKey(key) {
  if (typeof key !== "string" || key.length === 0) return { kind: "missing" };
  if (/\s/.test(key)) return { kind: "invalid", reason: "contains whitespace" };
  if (key.startsWith("sb_publishable_")) return { kind: "publishable" };
  if (key.startsWith("sb_secret_")) return { kind: "secret" };
  const parts = key.split(".");
  if (parts.length === 3 && key.startsWith("eyJ")) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], "base64url").toString("utf8"),
      );
      return {
        kind: "legacy_jwt",
        role: payload.role ?? null,
        ref: payload.ref ?? null,
        exp: payload.exp ?? null,
      };
    } catch {
      return { kind: "invalid", reason: "undecodable JWT" };
    }
  }
  return { kind: "invalid", reason: "unknown format" };
}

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
      return [false, `legacy JWT with role=${c.role} (expected anon)`];
  } else {
    if (c.kind === "publishable")
      return [false, "a publishable key was stored as the service-role key"];
    if (c.kind === "secret") return [true, "secret key (sb_secret_…)"];
    if (c.role !== "service_role")
      return [false, `legacy JWT with role=${c.role} (expected service_role)`];
  }
  if (c.ref !== ref)
    return [false, "legacy JWT issued for a different project ref"];
  if (typeof c.exp === "number" && c.exp < nowSec)
    return [false, "legacy JWT expired"];
  return [true, `legacy JWT, role=${c.role}, ref matches`];
}

/** Parse the project URL; expected https://<ref>.supabase.co */
export function checkUrl(url, ref) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return [false, "not a valid URL"];
  }
  if (u.protocol !== "https:") return [false, "not https"];
  if (u.pathname !== "/" && u.pathname !== "")
    return [false, "URL has a path; expected the bare project URL"];
  if (u.hostname !== `${ref}.supabase.co`)
    return [false, "host does not match <project ref>.supabase.co"];
  return [true, "https://<ref>.supabase.co, ref matches"];
}

function headersFor(key) {
  const h = { apikey: key, accept: "application/json" };
  // Legacy JWT keys are also sent as a bearer token; the new keys are not JWTs.
  if (classifyKey(key).kind === "legacy_jwt") h.authorization = `Bearer ${key}`;
  return h;
}

async function call(base, path, key, init = {}) {
  const res = await fetch(new URL(path, base), {
    ...init,
    headers: { ...headersFor(key), ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
  });
  let body = null;
  const text = await res.text();
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

async function main() {
  const {
    SUPABASE_URL: url,
    SUPABASE_PROJECT_REF: ref,
    SUPABASE_ANON_KEY: anon,
    SUPABASE_SERVICE_ROLE_KEY: service,
  } = process.env;

  if (!ref || !/^[a-z]{20}$/.test(ref))
    record(
      "FAIL",
      "project ref format",
      ref ? "expected 20 lowercase letters" : "missing",
    );
  else record("PASS", "project ref format", "20 lowercase letters");

  const [urlOk, urlInfo] = checkUrl(url ?? "", ref ?? "");
  record(urlOk ? "PASS" : "FAIL", "project URL", urlInfo);
  const [anonOk, anonInfo] = checkKey(anon, "anon", ref);
  record(anonOk ? "PASS" : "FAIL", "anon key", anonInfo);
  const [svcOk, svcInfo] = checkKey(service, "service", ref);
  record(svcOk ? "PASS" : "FAIL", "service-role key", svcInfo);
  if (anon && service && anon === service)
    record("FAIL", "keys differ", "anon and service-role keys are identical");

  if (!urlOk || !anonOk) return finish();

  // TLS: Node's fetch verifies the certificate chain and host name; a TLS error throws.
  try {
    const health = await call(url, "/auth/v1/health", anon);
    if (health.status === 200)
      record(
        "PASS",
        "TLS + Auth API health",
        `HTTP 200${health.body?.version ? `, GoTrue ${health.body.version}` : ""}`,
      );
    else record("FAIL", "Auth API health", `HTTP ${health.status}`);
  } catch (e) {
    record(
      "FAIL",
      "TLS / network to project URL",
      e?.cause?.code ?? e?.name ?? "error",
    );
    return finish();
  }

  const settings = await call(url, "/auth/v1/settings", anon);
  if (settings.status === 200 && settings.body) {
    const s = settings.body;
    record(
      "PASS",
      "Auth settings readable",
      `email provider=${s.external?.email ? "on" : "off"}, signup=${s.disable_signup ? "disabled" : "enabled"}, autoconfirm=${s.mailer_autoconfirm ? "on" : "off"}`,
    );
    if (!s.external?.email)
      record(
        "WARN",
        "email provider",
        "email sign-in is disabled in the project",
      );
  } else record("FAIL", "Auth settings", `HTTP ${settings.status}`);

  // PostgREST: an RPC that exists after the Stage 00 migrations. 404/PGRST202 still proves PostgREST answers.
  const rpc = await call(url, "/rest/v1/rpc/current_app_role", anon, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  const code =
    rpc.body && typeof rpc.body === "object" ? rpc.body.code : undefined;
  if (rpc.status === 200)
    record(
      "PASS",
      "PostgREST",
      `rpc current_app_role → HTTP 200 (value for anon: ${JSON.stringify(rpc.body)})`,
    );
  else if (rpc.status === 404 && code === "PGRST202")
    record(
      "WARN",
      "PostgREST",
      "reachable, but current_app_role() is not there yet (migrations not applied)",
    );
  else
    record("FAIL", "PostgREST", `HTTP ${rpc.status}${code ? `, ${code}` : ""}`);

  // Anonymous access to a protected table must not return rows (RLS / grants).
  const prof = await call(url, "/rest/v1/profiles?select=id&limit=1", anon);
  if (prof.status === 200 && Array.isArray(prof.body) && prof.body.length === 0)
    record("PASS", "anon cannot read profiles", "HTTP 200, 0 rows");
  else if ([401, 403].includes(prof.status))
    record("PASS", "anon cannot read profiles", `HTTP ${prof.status}`);
  else if (prof.status === 404)
    record(
      "WARN",
      "anon cannot read profiles",
      "table not exposed yet (migrations not applied)",
    );
  else
    record(
      "FAIL",
      "anon cannot read profiles",
      `HTTP ${prof.status}${Array.isArray(prof.body) ? `, ${prof.body.length} rows` : ""}`,
    );

  // Admin API must reject the anon key and accept the service-role key.
  const adminAnon = await call(
    url,
    "/auth/v1/admin/users?page=1&per_page=1",
    anon,
  );
  record(
    [401, 403].includes(adminAnon.status) ? "PASS" : "FAIL",
    "Admin API rejects anon key",
    `HTTP ${adminAnon.status}`,
  );
  if (svcOk) {
    const admin = await call(
      url,
      "/auth/v1/admin/users?page=1&per_page=1",
      service,
    );
    record(
      admin.status === 200 ? "PASS" : "FAIL",
      "Admin API accepts service-role key",
      `HTTP ${admin.status}`,
    );
  }
  return finish();
}

function finish() {
  const fail = results.filter((r) => r.status === "FAIL").length;
  const warn = results.filter((r) => r.status === "WARN").length;
  console.log(
    `\nAPI checks: ${results.length - fail - warn} passed, ${warn} warnings, ${fail} failed`,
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
    import("node:fs").then((fs) =>
      fs.appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        lines.join("\n") + "\n\n",
      ),
    );
  }
  process.exitCode = fail > 0 ? 1 : 0;
}

function selfTest() {
  const ref = "abcdefghijklmnopqrst";
  const jwt = (p) =>
    `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(p)).toString("base64url")}.sig`;
  const cases = [
    [checkUrl(`https://${ref}.supabase.co`, ref)[0], true],
    [checkUrl(`https://${ref}.supabase.co/rest/v1`, ref)[0], false],
    [checkUrl(`http://${ref}.supabase.co`, ref)[0], false],
    [checkUrl(`https://other.supabase.co`, ref)[0], false],
    [checkKey("sb_publishable_x", "anon", ref)[0], true],
    [checkKey("sb_secret_x", "anon", ref)[0], false],
    [checkKey("sb_secret_x", "service", ref)[0], true],
    [checkKey("sb_publishable_x", "service", ref)[0], false],
    [checkKey(jwt({ role: "anon", ref, exp: 9e9 }), "anon", ref)[0], true],
    [
      checkKey(jwt({ role: "service_role", ref, exp: 9e9 }), "anon", ref)[0],
      false,
    ],
    [
      checkKey(
        jwt({ role: "anon", ref: "zzzzzzzzzzzzzzzzzzzz", exp: 9e9 }),
        "anon",
        ref,
      )[0],
      false,
    ],
    [
      checkKey(jwt({ role: "service_role", ref, exp: 1 }), "service", ref)[0],
      false,
    ],
    [checkKey("", "anon", ref)[0], false],
    [checkKey("sb_publishable_x\n", "anon", ref)[0], false],
  ];
  const failed = cases.filter(([got, want]) => got !== want).length;
  console.log(`self-test: ${cases.length - failed}/${cases.length} passed`);
  process.exitCode = failed ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes("--self-test")) selfTest();
  else
    main().catch((e) => {
      // Print only the error class, never request details (they could contain headers).
      console.log(`FAIL unexpected error — ${e?.name ?? "error"}`);
      process.exitCode = 1;
    });
}
