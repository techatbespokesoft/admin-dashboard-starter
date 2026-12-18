// Aggregations used by the API. Pure functions over the daily rows.

export function totals(rows) {
  const t = rows.reduce(
    (a, r) => ({
      spend: a.spend + r.spend,
      impressions: a.impressions + r.impressions,
      clicks: a.clicks + r.clicks,
      conversions: a.conversions + r.conversions,
    }),
    { spend: 0, impressions: 0, clicks: 0, conversions: 0 },
  );
  return {
    ...t,
    cpm: t.impressions ? (t.spend / t.impressions) * 1000 : 0,
    ctr: t.impressions ? t.clicks / t.impressions : 0,
    cpa: t.conversions ? t.spend / t.conversions : 0,
  };
}

export function lastDate(rows) {
  return rows.reduce((m, r) => (r.date > m ? r.date : m), "");
}

export function shiftDate(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Rows in the window of `days` ending at `end` (inclusive). */
export function window(rows, end, days) {
  const start = shiftDate(end, -(days - 1));
  return rows.filter((r) => r.date >= start && r.date <= end);
}

/** Relative change, or null when the base is zero. */
export function delta(now, before) {
  return before ? now / before - 1 : null;
}

export function summary(rows, days = 30) {
  const end = lastDate(rows);
  const cur = totals(window(rows, end, days));
  const prev = totals(window(rows, shiftDate(end, -days), days));
  const keys = ["spend", "impressions", "clicks", "conversions", "cpm", "ctr", "cpa"];
  return {
    end,
    days,
    current: cur,
    previous: prev,
    delta: Object.fromEntries(keys.map((k) => [k, delta(cur[k], prev[k])])),
  };
}

export function series(rows, days = 30) {
  const end = lastDate(rows);
  const byDate = new Map();
  for (const r of window(rows, end, days)) {
    const d = byDate.get(r.date) || { date: r.date, spend: 0, clicks: 0, impressions: 0 };
    d.spend += r.spend;
    d.clicks += r.clicks;
    d.impressions += r.impressions;
    byDate.set(r.date, d);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function byPlatform(rows, days = 30) {
  const end = lastDate(rows);
  const groups = new Map();
  for (const r of window(rows, end, days)) {
    if (!groups.has(r.platform)) groups.set(r.platform, []);
    groups.get(r.platform).push(r);
  }
  const all = totals(window(rows, end, days)).spend;
  return [...groups.entries()]
    .map(([platform, rs]) => {
      const t = totals(rs);
      return { platform, ...t, share: all ? t.spend / all : 0 };
    })
    .sort((a, b) => b.spend - a.spend);
}

const SORTABLE = new Set(["name", "platform", "status", "spend", "impressions", "clicks", "conversions", "cpm", "ctr", "cpa"]);

/** Campaign table with search, platform filter, sort and pagination. */
export function campaignTable(campaigns, rows, { days = 30, q = "", platform = "", sort = "spend", dir = "desc", page = 1, size = 10 } = {}) {
  const end = lastDate(rows);
  const win = window(rows, end, days);
  const byCamp = new Map();
  for (const r of win) {
    if (!byCamp.has(r.campaign)) byCamp.set(r.campaign, []);
    byCamp.get(r.campaign).push(r);
  }
  const needle = q.trim().toLowerCase();
  let items = campaigns
    .filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.id.toLowerCase().includes(needle))
    .filter((c) => !platform || c.platform === platform)
    .map((c) => ({ ...c, ...totals(byCamp.get(c.id) || []) }));
  const key = SORTABLE.has(sort) ? sort : "spend";
  const sign = dir === "asc" ? 1 : -1;
  items.sort((a, b) => (typeof a[key] === "string" ? a[key].localeCompare(b[key]) : a[key] - b[key]) * sign);
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(Math.max(1, page), pages);
  items = items.slice((p - 1) * size, p * size);
  return { total, page: p, pages, size, sort: key, dir: sign > 0 ? "asc" : "desc", items };
}
