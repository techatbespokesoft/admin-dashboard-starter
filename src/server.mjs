// Mock API and static file server. No dependencies.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generate } from "./data.mjs";
import { summary, series, byPlatform, campaignTable } from "./metrics.mjs";
import { toCsv } from "./csv.mjs";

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

/** Filter and sort parameters shared by the JSON and CSV campaign routes. */
const tableQuery = (q) => ({
  days: int(q.get("days"), 30, 1, 90),
  q: q.get("q") || "",
  platform: q.get("platform") || "",
  sort: q.get("sort") || "spend",
  dir: q.get("dir") || "desc",
});

export function createApp(data = generate()) {
  const csv = {
    "/api/campaigns.csv": (q) => {
      const query = tableQuery(q);
      const all = campaignTable(data.campaigns, data.daily, { ...query, page: 1, size: Math.max(1, data.campaigns.length) });
      return { body: toCsv(all.items, CSV_COLUMNS), filename: `campaigns-${query.days}d.csv` };
    },
  };

  const routes = {
    "/api/summary": (q) => summary(data.daily, int(q.get("days"), 30, 1, 45)),
    "/api/series": (q) => series(data.daily, int(q.get("days"), 30, 1, 90)),
    "/api/platforms": (q) => byPlatform(data.daily, int(q.get("days"), 30, 1, 90)),
    "/api/campaigns": (q) =>
      campaignTable(data.campaigns, data.daily, {
        ...tableQuery(q),
        page: int(q.get("page"), 1, 1, 1000),
        size: int(q.get("size"), 10, 1, 100),
      }),
    "/api/users": () => data.users,
  };

  return createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (csv[url.pathname] && req.method === "GET") {
      const { body, filename } = csv[url.pathname](url.searchParams);
      res.writeHead(200, {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
      });
      res.end(body);
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      const handler = routes[url.pathname];
      if (!handler || req.method !== "GET") {
        res.writeHead(404, { "content-type": "application/json" }).end('{"error":"not found"}');
        return;
      }
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(handler(url.searchParams)));
      return;
    }
    const rel = url.pathname === "/" ? "/index.html" : url.pathname;
    const path = normalize(join(PUBLIC, rel));
    if (!path.startsWith(PUBLIC)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(path);
      res.writeHead(200, { "content-type": TYPES[extname(path)] || "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end("Not found");
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 5173);
  createApp().listen(port, () => console.log(`Dashboard on http://localhost:${port}/`));
}
