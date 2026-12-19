// Mock API, cookie session and static file server. No dependencies.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { generate } from "./data.mjs";
import { summary, series, byPlatform, campaignTable, checkRange, firstDate, lastDate } from "./metrics.mjs";
import { toCsv } from "./csv.mjs";
import { COOKIE, demoUsers, parseCookies, readSession, safeNext, sessionCookie, sessionSecret, signSession, verifyPassword } from "./auth.mjs";

const PUBLIC = resolve(fileURLToPath(new URL("../public", import.meta.url)));
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };

const int = (v, d, min, max) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

const CSV_COLUMNS = [
  ["id", "ID"],
  ["name", "Campaign"],
  ["platform", "Platform"],
  ["status", "Status"],
  ["spend", "Spend", (c) => Math.round(c.spend)],
  ["impressions", "Impressions"],
  ["clicks", "Clicks"],
  ["conversions", "Conversions"],
  ["ctr", "CTR", (c) => Number(c.ctr.toFixed(6))],
  ["cpm", "CPM", (c) => Number(c.cpm.toFixed(2))],
  ["cpa", "CPA", (c) => Number(c.cpa.toFixed(2))],
];

/** Longest custom range, in days, that the API accepts. */
export const MAX_RANGE_DAYS = 366;

/** Filter and sort parameters shared by the JSON and CSV campaign routes. */
const tableQuery = (q, period) => ({
  ...period,
  q: q.get("q") || "",
  platform: q.get("platform") || "",
  sort: q.get("sort") || "spend",
  dir: q.get("dir") || "desc",
});

const CURRENCIES = ["VND", "USD", "SGD"];
const PUBLIC_PATHS = new Set(["/signin", "/signin.js", "/styles.css", "/theme.js"]);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * The reporting period of a request: `from` and `to` (both, validated, 400 on bad input) or
 * `days` (clamped to 1..maxDays) when neither is given.
 */
function periodQuery(q, bounds, maxDays) {
  const from = q.get("from");
  const to = q.get("to");
  if (from === null && to === null) return { days: int(q.get("days"), 30, 1, maxDays) };
  const error = checkRange(from, to, { ...bounds, maxDays: MAX_RANGE_DAYS });
  if (error) throw new HttpError(400, error);
  return { from, to };
}

/** Metrics functions take a number of days or a `{from, to}` range. */
const periodArg = (p) => (p.from ? { from: p.from, to: p.to } : p.days);

async function readBody(req, limit = 16 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, "body too large");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!/json/.test(req.headers["content-type"] || "")) return Object.fromEntries(new URLSearchParams(text));
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    // fall through
  }
  throw new HttpError(400, "invalid JSON");
}

function validSettings(b) {
  const org = typeof b.org === "string" ? b.org.trim() : "";
  const budget = Number(b.budget);
  if (!org || org.length > 80) throw new HttpError(400, "org must be 1-80 characters");
  if (!CURRENCIES.includes(b.currency)) throw new HttpError(400, `currency must be one of ${CURRENCIES.join(", ")}`);
  if (!Number.isFinite(budget) || budget < 0) throw new HttpError(400, "budget must be a number of 0 or more");
  return { org, currency: b.currency, budget };
}

/**
 * @param {ReturnType<typeof generate>} data
 * @param {{secret?: string, users?: ReturnType<typeof demoUsers>}} options
 */
export function createApp(data = generate(), { secret = sessionSecret(), users = demoUsers() } = {}) {
  let settings = { org: "Sample company", currency: "VND", budget: 150000000 };
  const findUser = (username) => users.find((u) => u.username === username) || null;
  const publicUser = (u) => ({ username: u.username, name: u.name, role: u.role });
  const adminOnly = (user) => {
    if (user.role !== "admin") throw new HttpError(403, "admin role required");
  };

  const bounds = { start: firstDate(data.daily), end: lastDate(data.daily) };
  const period = (q, maxDays = 90) => periodQuery(q, bounds, maxDays);

  const csv = {
    "/api/campaigns.csv": (q) => {
      const query = tableQuery(q, period(q));
      const all = campaignTable(data.campaigns, data.daily, { ...query, page: 1, size: Math.max(1, data.campaigns.length) });
      const label = query.from ? `${query.from}_${query.to}` : `${query.days}d`;
      return { body: toCsv(all.items, CSV_COLUMNS), filename: `campaigns-${label}.csv` };
    },
  };

  const routes = {
    "GET /api/range": () => ({ ...bounds, maxDays: MAX_RANGE_DAYS }),
    "GET /api/summary": (q) => summary(data.daily, periodArg(period(q, 45))),
    "GET /api/series": (q) => series(data.daily, periodArg(period(q))),
    "GET /api/platforms": (q) => byPlatform(data.daily, periodArg(period(q))),
    "GET /api/campaigns": (q) =>
      campaignTable(data.campaigns, data.daily, {
        ...tableQuery(q, period(q)),
        page: int(q.get("page"), 1, 1, 1000),
        size: int(q.get("size"), 10, 1, 100),
      }),
    "GET /api/users": () => data.users,
    "GET /api/me": (_q, user) => publicUser(user),
    "GET /api/settings": (_q, user) => {
      adminOnly(user);
      return settings;
    },
    "PUT /api/settings": async (_q, user, req) => {
      adminOnly(user);
      settings = validSettings(await readBody(req));
      return settings;
    },
  };

  const json = (res, status, body, headers = {}) =>
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers }).end(JSON.stringify(body));
  const redirect = (res, location, headers = {}) => res.writeHead(303, { location, ...headers }).end();

  async function sendFile(res, rel, status = 200) {
    const path = normalize(join(PUBLIC, rel));
    if (!path.startsWith(PUBLIC + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(path);
      res.writeHead(status, { "content-type": TYPES[extname(path)] || "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end("Not found");
    }
  }

  async function signIn(req, res) {
    const body = await readBody(req);
    const next = safeNext(body.next);
    const user = findUser(String(body.username || "").trim().toLowerCase());
    if (!user || !verifyPassword(body.password || "", user.hash)) {
      redirect(res, `/signin?error=1&next=${encodeURIComponent(next)}`);
      return;
    }
    redirect(res, next, { "set-cookie": sessionCookie(signSession(user.username, secret)) });
  }

  async function handle(req, res) {
    const url = new URL(req.url, "http://localhost");
    const path = url.pathname;
    const user = findUser(readSession(parseCookies(req.headers.cookie)[COOKIE], secret));

    if (path === "/api/signin" && req.method === "POST") return signIn(req, res);
    if (path === "/api/signout" && req.method === "POST") return redirect(res, "/signin", { "set-cookie": sessionCookie("", 0) });
    if (path === "/signin") return user ? redirect(res, "/") : sendFile(res, "/signin.html");
    if (PUBLIC_PATHS.has(path)) return sendFile(res, path);

    if (!user) {
      if (path.startsWith("/api/")) return json(res, 401, { error: "sign in required" });
      return redirect(res, `/signin?next=${encodeURIComponent(path + url.search)}`);
    }

    if (csv[path] && req.method === "GET") {
      const { body, filename } = csv[path](url.searchParams);
      res.writeHead(200, {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
      });
      res.end(body);
      return;
    }
    if (path.startsWith("/api/")) {
      const handler = Object.hasOwn(routes, `${req.method} ${path}`) ? routes[`${req.method} ${path}`] : null;
      if (!handler) return json(res, 404, { error: "not found" });
      return json(res, 200, await handler(url.searchParams, user, req));
    }
    // Settings has a server path so the role check also covers direct navigation.
    if (path === "/settings") return user.role === "admin" ? redirect(res, "/#/settings") : sendFile(res, "/403.html", 403);
    return sendFile(res, path === "/" ? "/index.html" : path);
  }

  return createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (res.headersSent) return res.end();
      if (err instanceof HttpError) return json(res, err.status, { error: err.message });
      console.error(err);
      json(res, 500, { error: "internal error" });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 5173);
  createApp().listen(port, () => console.log(`Dashboard on http://localhost:${port}/`));
}
