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

export function firstDate(rows) {
  return rows.reduce((m, r) => (!m || r.date < m ? r.date : m), "");
}

export function shiftDate(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Number of days from `from` to `to`, both included. */
export function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && shiftDate(s, 0) === s;
}

/**
 * Checks a custom date range against the data bounds.
 * @returns {string | null} an error message, or null when the range is valid
 */
export function checkRange(from, to, { start, end, maxDays = 366 }) {
  if (!isIsoDate(from) || !isIsoDate(to)) return "from and to must both be dates as YYYY-MM-DD";
  if (from > to) return "from must be on or before to";
  if (daysBetween(from, to) > maxDays) return `the range can span at most ${maxDays} days`;
  if (from < start || to > end) return `the range must fall between ${start} and ${end}`;
  return null;
}

/** Rows in the window of `days` ending at `end` (inclusive). */
export function window(rows, end, days) {
  return between(rows, shiftDate(end, -(days - 1)), end);
}

/** Rows dated from `from` to `to`, both included. */
export function between(rows, from, to) {
  return rows.filter((r) => r.date >= from && r.date <= to);
}

/**
 * A period is a number of days ending at the last row, or an explicit `{from, to}` range.
 * @param {object[]} rows
 * @param {number | {from: string, to: string}} period
 */
export function resolvePeriod(rows, period = 30) {
  if (typeof period === "number") {
    const to = lastDate(rows);
    return { from: shiftDate(to, -(period - 1)), to, days: period };
  }
  return { from: period.from, to: period.to, days: daysBetween(period.from, period.to) };
}

/** Relative change, or null when the base is zero. */
export function delta(now, before) {
  return before ? now / before - 1 : null;
}

/**
 * Totals for the period and for the previous period of equal length, which ends the day before
 * the period starts. When the data does not reach back that far, `comparable` is false and every
 * delta is null instead of a change against a partial window.
 */
export function summary(rows, period = 30) {
  const { from, to, days } = resolvePeriod(rows, period);
  const previousTo = shiftDate(from, -1);
  const previousFrom = shiftDate(from, -days);
  const cur = totals(between(rows, from, to));
  const prev = totals(between(rows, previousFrom, previousTo));
  const comparable = rows.length > 0 && previousFrom >= firstDate(rows);
  const keys = ["spend", "impressions", "clicks", "conversions", "cpm", "ctr", "cpa"];
  return {
    from,
    to,
    end: to,
    days,
    previousFrom,
    previousTo,
    comparable,
    current: cur,
    previous: prev,
    delta: Object.fromEntries(keys.map((k) => [k, comparable ? delta(cur[k], prev[k]) : null])),
  };
}

export function series(rows, period = 30) {
  const { from, to } = resolvePeriod(rows, period);
  const byDate = new Map();
  for (const r of between(rows, from, to)) {
    const d = byDate.get(r.date) || { date: r.date, spend: 0, clicks: 0, impressions: 0 };
    d.spend += r.spend;
    d.clicks += r.clicks;
    d.impressions += r.impressions;
    byDate.set(r.date, d);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function byPlatform(rows, period = 30) {
  const { from, to } = resolvePeriod(rows, period);
  const win = between(rows, from, to);
  const groups = new Map();
  for (const r of win) {
    if (!groups.has(r.platform)) groups.set(r.platform, []);
    groups.get(r.platform).push(r);
  }
  const all = totals(win).spend;
  return [...groups.entries()]
    .map(([platform, rs]) => {
      const t = totals(rs);
      return { platform, ...t, share: all ? t.spend / all : 0 };
    })
    .sort((a, b) => b.spend - a.spend);
}

const SORTABLE = new Set(["name", "platform", "status", "spend", "impressions", "clicks", "conversions", "cpm", "ctr", "cpa"]);

/** Campaign table with search, platform filter, sort and pagination. Pass `days`, or `from` and `to`. */
export function campaignTable(campaigns, rows, { days = 30, from, to, q = "", platform = "", sort = "spend", dir = "desc", page = 1, size = 10 } = {}) {
  const period = resolvePeriod(rows, from && to ? { from, to } : days);
  const win = between(rows, period.from, period.to);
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
