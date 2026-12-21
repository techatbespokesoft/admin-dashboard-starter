import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.mjs";
import { generate } from "../src/data.mjs";

let server;
let base;
const cookies = {};

const signIn = async (username, password, next = "/") => {
  const res = await fetch(`${base}/api/signin`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username, password, next }),
    redirect: "manual",
  });
  return res;
};

const cookieOf = (res) => (res.headers.get("set-cookie") || "").split(";")[0];

before(async () => {
  server = createApp(undefined, { secret: "test-secret" });
  await new Promise((ok) => server.listen(0, ok));
  base = `http://localhost:${server.address().port}`;
  cookies.admin = cookieOf(await signIn("admin", "admin-demo"));
  cookies.viewer = cookieOf(await signIn("viewer", "viewer-demo"));
});

after(() => server.close());

const get = (path, as = "admin", init = {}) => fetch(`${base}${path}`, { redirect: "manual", ...init, headers: { cookie: cookies[as] || "", ...init.headers } });

test("serves the app shell to a signed-in user", async () => {
  const res = await get("/");
  assert.equal(res.status, 200);
  assert.match(await res.text(), /<main id="view"/);
});

test("summary, series, platforms, campaigns, users and me respond with JSON", async () => {
  for (const path of ["summary", "series?days=7", "platforms", "campaigns?q=1&sort=cpm&dir=asc", "users", "me"]) {
    const res = await get(`/api/${path}`);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get("content-type"), /json/);
    await res.json();
  }
});

test("days are clamped to the supported range", async () => {
  const s = await (await get("/api/series?days=9999")).json();
  assert.equal(s.length, 90);
});

test("unknown API paths are 404 and path traversal is refused", async () => {
  assert.equal((await get("/api/nope")).status, 404);
  assert.equal((await get("/api/__proto__")).status, 404);
  const res = await get("/..%2fpackage.json");
  assert.notEqual(res.status, 200);
});

test("sign-in sets an HttpOnly SameSite=Lax cookie and returns to the requested page", async () => {
  const res = await signIn("admin", "admin-demo", "/#/campaigns");
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "/#/campaigns");
  assert.match(res.headers.get("set-cookie"), /^session=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+$/);
});

test("wrong password and off-site next are refused", async () => {
  const bad = await signIn("admin", "nope");
  assert.equal(bad.status, 303);
  assert.match(bad.headers.get("location"), /^\/signin\?error=1/);
  assert.equal(bad.headers.get("set-cookie"), null);
  const offsite = await signIn("admin", "admin-demo", "//example.com/");
  assert.equal(offsite.headers.get("location"), "/");
});

test("unauthenticated pages redirect to sign-in and the API returns 401", async () => {
  const page = await get("/", "nobody");
  assert.equal(page.status, 303);
  assert.equal(page.headers.get("location"), "/signin?next=%2F");
  assert.equal((await get("/app.js", "nobody")).status, 303);
  const apiRes = await get("/api/summary", "nobody");
  assert.equal(apiRes.status, 401);
  assert.deepEqual(await apiRes.json(), { error: "sign in required" });
  assert.equal((await get("/api/campaigns.csv", "nobody")).status, 401);
  assert.equal((await get("/signin", "nobody")).status, 200);
  assert.equal((await get("/styles.css", "nobody")).status, 200);
});

test("a tampered or signed-out cookie is not a session", async () => {
  const forged = cookies.viewer.replace(/.$/, (c) => (c === "A" ? "B" : "A"));
  assert.equal((await fetch(`${base}/api/me`, { headers: { cookie: forged } })).status, 401);
  const out = await get("/api/signout", "admin", { method: "POST" });
  assert.equal(out.status, 303);
  assert.match(out.headers.get("set-cookie"), /^session=; .*Max-Age=0/);
});

test("viewers cannot open Settings; admins can read and save them", async () => {
  assert.equal((await get("/api/settings", "viewer")).status, 403);
  assert.equal((await get("/api/settings", "viewer", { method: "PUT", headers: { "content-type": "application/json" }, body: "{}" })).status, 403);
  const page = await get("/settings", "viewer");
  assert.equal(page.status, 403);
  assert.match(await page.text(), /admin role/);

  assert.equal((await get("/settings")).headers.get("location"), "/#/settings");
  assert.equal((await get("/api/settings")).status, 200);
  const put = (body) => get("/api/settings", "admin", { method: "PUT", headers: { "content-type": "application/json" }, body });
  const saved = await put(JSON.stringify({ org: "Demo org", currency: "USD", budget: "5000" }));
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { org: "Demo org", currency: "USD", budget: 5000 });
  assert.equal((await put('{"org":"x","currency":"EUR","budget":1}')).status, 400);
  assert.equal((await put("not json")).status, 400);
  assert.equal((await get("/api/me", "viewer").then((r) => r.json())).role, "viewer");
});

test("campaign CSV export applies filter and sort, and escapes cells", async () => {
  const data = {
    campaigns: [
      { id: "C1", name: 'Launch, "wave"', platform: "Meta", status: "active" },
      { id: "C2", name: "=cmd|calc", platform: "Meta", status: "paused" },
      { id: "C3", name: "Line\nbreak", platform: "TikTok", status: "active" },
    ],
    daily: [
      { date: "2027-01-31", campaign: "C1", platform: "Meta", spend: 500, impressions: 10000, clicks: 100, conversions: 5 },
      { date: "2027-01-31", campaign: "C2", platform: "Meta", spend: 900, impressions: 20000, clicks: 50, conversions: 1 },
      { date: "2027-01-31", campaign: "C3", platform: "TikTok", spend: 100, impressions: 1000, clicks: 10, conversions: 0 },
    ],
    users: [],
  };
  const app = createApp(data, { secret: "test-secret" });
  await new Promise((ok) => app.listen(0, ok));
  try {
    const res = await fetch(`http://localhost:${app.address().port}/api/campaigns.csv?platform=Meta&sort=spend&dir=asc`, {
      headers: { cookie: cookies.viewer },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /^text\/csv/);
    assert.match(res.headers.get("content-disposition"), /^attachment; filename="campaigns-30d\.csv"$/);
    const lines = (await res.text()).split("\r\n");
    assert.equal(lines[0], "ID,Campaign,Platform,Status,Spend,Impressions,Clicks,Conversions,CTR,CPM,CPA");
    assert.equal(lines[1], 'C1,"Launch, ""wave""",Meta,active,500,10000,100,5,0.01,50,100');
    assert.equal(lines[2], "C2,'=cmd|calc,Meta,paused,900,20000,50,1,0.0025,45,900");
    assert.equal(lines[3], "");
    assert.equal(lines.length, 4);
  } finally {
    app.close();
  }
});

test("range reports the data bounds and the longest custom span", async () => {
  assert.deepEqual(await (await get("/api/range")).json(), { start: "2026-11-03", end: "2027-01-31", maxDays: 366 });
});

test("every data route accepts from and to", async () => {
  const q = "from=2027-01-10&to=2027-01-16";
  const s = await (await get(`/api/summary?${q}`)).json();
  assert.deepEqual([s.from, s.to, s.days, s.previousFrom, s.previousTo], ["2027-01-10", "2027-01-16", 7, "2027-01-03", "2027-01-09"]);
  const series = await (await get(`/api/series?${q}`)).json();
  assert.deepEqual([series.length, series[0].date, series.at(-1).date], [7, "2027-01-10", "2027-01-16"]);
  assert.equal((await get(`/api/platforms?${q}`)).status, 200);
  const table = await (await get(`/api/campaigns?${q}&size=100`)).json();
  const spend = table.items.reduce((a, c) => a + c.spend, 0);
  assert.equal(Math.round(spend), Math.round(s.current.spend));
  const csv = await get(`/api/campaigns.csv?${q}`, "viewer");
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-disposition"), /filename="campaigns-2027-01-10_2027-01-16\.csv"/);
});

test("bad ranges are refused with 400 on every data route", async () => {
  const bad = [
    "from=2027-01-10",
    "to=2027-01-10",
    "from=2027-01-10&to=",
    "from=2027-02-30&to=2027-03-01",
    "from=10/01/2027&to=2027-01-16",
    "from=2027-01-16&to=2027-01-10",
    "from=2026-01-01&to=2027-01-10",
    "from=2027-01-10&to=2027-02-01",
  ];
  for (const route of ["summary", "series", "platforms", "campaigns", "campaigns.csv"]) {
    for (const q of bad) {
      const res = await get(`/api/${route}?${q}`);
      assert.equal(res.status, 400, `${route}?${q}`);
      assert.match((await res.json()).error, /from|range/);
    }
  }
});

test("a range longer than the maximum span is refused", async () => {
  const app = createApp(generate({ days: 400, campaigns: 2, users: 1 }), { secret: "test-secret" });
  await new Promise((ok) => app.listen(0, ok));
  try {
    const url = (q) => fetch(`http://localhost:${app.address().port}/api/summary?${q}`, { headers: { cookie: cookies.admin } });
    assert.equal((await url("from=2026-01-31&to=2027-01-31")).status, 200);
    const res = await url("from=2026-01-30&to=2027-01-31");
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /366 days/);
  } finally {
    app.close();
  }
});

test("every response carries the security headers", async () => {
  for (const [path, as] of [["/", "admin"], ["/api/summary", "admin"], ["/signin", "nobody"], ["/api/summary", "nobody"], ["/settings", "viewer"], ["/api/nope", "admin"]]) {
    const res = await get(path, as);
    const csp = res.headers.get("content-security-policy");
    assert.match(csp, /default-src 'none'/, path);
    assert.match(csp, /script-src 'self'(;|$)/, path);
    assert.match(csp, /frame-ancestors 'none'/, path);
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/, path);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff", path);
    assert.equal(res.headers.get("x-frame-options"), "DENY", path);
    assert.equal(res.headers.get("referrer-policy"), "same-origin", path);
    assert.equal(res.headers.get("cross-origin-opener-policy"), "same-origin", path);
    assert.match(res.headers.get("permissions-policy"), /camera=\(\)/, path);
  }
});

test("pages have no inline script or style attribute that the policy would block", async () => {
  for (const [path, as] of [["/", "admin"], ["/signin", "nobody"], ["/settings", "viewer"]]) {
    const html = await (await get(path, as)).text();
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/, path);
    assert.doesNotMatch(html, /\sstyle=|<style|\son[a-z]+=/i, path);
  }
});

const putSettings = (body, headers = {}) =>
  get("/api/settings", "admin", { method: "PUT", headers: { "content-type": "application/json", ...headers }, body });

test("a body over 1 MB is refused with 413", async () => {
  const big = JSON.stringify({ org: "x".repeat(1024 * 1024), currency: "USD", budget: 1 });
  const res = await putSettings(big);
  assert.equal(res.status, 413);
  assert.deepEqual(await res.json(), { error: "body too large" });
  const ok = await putSettings(JSON.stringify({ org: "Demo org", currency: "USD", budget: 1, note: "y".repeat(1000) }));
  assert.equal(ok.status, 200);
});

test("malformed JSON answers 400, never 500", async () => {
  for (const body of ["not json", "{", '{"org":', "", "null", "[]", '"text"', "42"]) {
    const res = await putSettings(body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.match((await res.json()).error, /JSON/);
  }
});

test("prototype keys are rejected in bodies and filters", async () => {
  for (const body of ['{"__proto__":{"role":"admin"},"org":"x","currency":"USD","budget":1}', '{"constructor":{"prototype":{"x":1}}}', '{"org":"x","nested":{"prototype":1}}']) {
    const res = await putSettings(body);
    assert.equal(res.status, 400, body);
    assert.match((await res.json()).error, /not allowed/);
  }
  const form = await fetch(`${base}/api/signin`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "username=admin&password=admin-demo&__proto__=x",
    redirect: "manual",
  });
  assert.equal(form.status, 400);
  for (const key of ["__proto__", "constructor", "prototype"]) {
    for (const param of ["sort", "platform", "dir"]) {
      assert.equal((await get(`/api/campaigns?${param}=${key}`)).status, 400, `${param}=${key}`);
      assert.equal((await get(`/api/campaigns.csv?${param}=${key}`)).status, 400, `csv ${param}=${key}`);
    }
  }
  assert.equal(({}).polluted, undefined);
  assert.equal((await get("/api/settings").then((r) => r.json())).role, undefined);
});

test("unknown errors return a generic 500 without a stack trace", async () => {
  const data = generate({ days: 10, campaigns: 2, users: 1 });
  Object.defineProperty(data, "users", {
    get() {
      throw new Error("database password rejected at /srv/app/db.mjs:12");
    },
  });
  const logged = [];
  const app = createApp(data, { secret: "test-secret", log: (err) => logged.push(err) });
  await new Promise((ok) => app.listen(0, ok));
  try {
    const res = await fetch(`http://localhost:${app.address().port}/api/users`, { headers: { cookie: cookies.admin } });
    assert.equal(res.status, 500);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    const text = await res.text();
    assert.deepEqual(JSON.parse(text), { error: "internal error" });
    assert.doesNotMatch(text, /password|\/srv|\.mjs|at /);
    assert.equal(logged.length, 1);
  } finally {
    app.close();
  }
});
