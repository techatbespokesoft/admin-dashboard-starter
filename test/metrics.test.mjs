import { test } from "node:test";
import assert from "node:assert/strict";
import { totals, window, delta, summary, series, byPlatform, campaignTable, shiftDate, daysBetween, isIsoDate, checkRange, resolvePeriod } from "../src/metrics.mjs";

const row = (date, o = {}) => ({ date, campaign: "C1", platform: "Meta", spend: 100, impressions: 1000, clicks: 10, conversions: 1, ...o });

test("totals derive CPM, CTR and CPA", () => {
  const t = totals([row("2027-01-01"), row("2027-01-02")]);
  assert.equal(t.spend, 200);
  assert.equal(t.cpm, 100);
  assert.equal(t.ctr, 0.01);
  assert.equal(t.cpa, 100);
});

test("totals of nothing are zeros, not NaN", () => {
  const t = totals([]);
  assert.deepEqual([t.cpm, t.ctr, t.cpa], [0, 0, 0]);
});

test("window is inclusive and crosses month boundaries", () => {
  assert.equal(shiftDate("2027-03-01", -1), "2027-02-28");
  const rows = ["2027-02-27", "2027-02-28", "2027-03-01"].map((d) => row(d));
  assert.equal(window(rows, "2027-03-01", 2).length, 2);
});

test("delta is null on a zero base", () => {
  assert.equal(delta(5, 0), null);
  assert.equal(delta(150, 100), 0.5);
});

test("summary compares with the previous window of equal length", () => {
  const rows = [row("2027-01-01", { spend: 100 }), row("2027-01-02", { spend: 300 })];
  const s = summary(rows, 1);
  assert.equal(s.current.spend, 300);
  assert.equal(s.previous.spend, 100);
  assert.equal(s.delta.spend, 2);
});

test("series sums by day in date order", () => {
  const rows = [row("2027-01-02"), row("2027-01-01"), row("2027-01-02", { campaign: "C2" })];
  assert.deepEqual(series(rows, 5).map((d) => [d.date, d.spend]), [["2027-01-01", 100], ["2027-01-02", 200]]);
});

test("platform shares add up to one", () => {
  const rows = [row("2027-01-01"), row("2027-01-01", { platform: "TikTok", spend: 300 })];
  const p = byPlatform(rows, 1);
  assert.equal(p[0].platform, "TikTok");
  assert.equal(p.reduce((a, x) => a + x.share, 0), 1);
});

test("campaign table searches, filters, sorts and paginates", () => {
  const campaigns = [
    { id: "C1", name: "Alpha", platform: "Meta", status: "active" },
    { id: "C2", name: "Beta", platform: "TikTok", status: "active" },
    { id: "C3", name: "Alphabet", platform: "Meta", status: "paused" },
  ];
  const rows = [row("2027-01-01", { campaign: "C1", spend: 5 }), row("2027-01-01", { campaign: "C2", spend: 9 }), row("2027-01-01", { campaign: "C3", spend: 7 })];
  assert.deepEqual(campaignTable(campaigns, rows).items.map((c) => c.id), ["C2", "C3", "C1"]);
  assert.deepEqual(campaignTable(campaigns, rows, { q: "alpha", sort: "name", dir: "asc" }).items.map((c) => c.id), ["C1", "C3"]);
  assert.equal(campaignTable(campaigns, rows, { platform: "TikTok" }).total, 1);
  const paged = campaignTable(campaigns, rows, { size: 2, page: 9 });
  assert.equal(paged.page, 2);
  assert.equal(paged.items.length, 1);
  assert.equal(campaignTable(campaigns, rows, { sort: "__proto__" }).sort, "spend");
});

// One row per day from 2027-01-01 to 2027-03-31, spend = day number (1, 2, 3...).
const year = Array.from({ length: 90 }, (_, i) => row(shiftDate("2027-01-01", i), { spend: i + 1 }));
const sum = (a, b) => ((a + b) * (b - a + 1)) / 2;

test("daysBetween counts both ends and crosses month and leap boundaries", () => {
  assert.equal(daysBetween("2027-01-31", "2027-01-31"), 1);
  assert.equal(daysBetween("2027-01-31", "2027-03-01"), 30);
  assert.equal(daysBetween("2028-02-01", "2028-03-01"), 30);
});

test("isIsoDate accepts real calendar dates only", () => {
  for (const s of ["2027-01-31", "2028-02-29"]) assert.ok(isIsoDate(s), s);
  for (const s of ["2027-02-29", "2027-02-30", "2027-13-01", "2027-1-5", "20270101", "", null, "2027-01-31T00:00"]) assert.ok(!isIsoDate(s), String(s));
});

test("checkRange rejects bad order, span and bounds", () => {
  const b = { start: "2026-01-01", end: "2027-12-31", maxDays: 366 };
  assert.equal(checkRange("2027-01-01", "2027-01-31", b), null);
  assert.equal(checkRange("2027-01-05", "2027-01-05", b), null);
  assert.match(checkRange("2027-01-31", "2027-01-01", b), /on or before/);
  assert.match(checkRange("2027-01-01", null, b), /YYYY-MM-DD/);
  assert.match(checkRange("2026-01-01", "2027-01-02", b), /366 days/);
  assert.equal(checkRange("2026-01-01", "2027-01-01", b), null);
  assert.match(checkRange("2025-12-31", "2026-01-10", b), /between/);
  assert.match(checkRange("2027-12-01", "2028-01-01", b), /between/);
});

test("resolvePeriod turns days or a range into inclusive dates", () => {
  assert.deepEqual(resolvePeriod(year, 7), { from: "2027-03-25", to: "2027-03-31", days: 7 });
  assert.deepEqual(resolvePeriod(year, { from: "2027-02-10", to: "2027-02-12" }), { from: "2027-02-10", to: "2027-02-12", days: 3 });
});

test("summary over an arbitrary window compares with the previous window of equal length", () => {
  // 2027-02-01..2027-02-10 is days 32..41; the previous 10 days are 22..31 (2027-01-22..2027-01-31).
  const s = summary(year, { from: "2027-02-01", to: "2027-02-10" });
  assert.equal(s.days, 10);
  assert.deepEqual([s.previousFrom, s.previousTo], ["2027-01-22", "2027-01-31"]);
  assert.equal(s.current.spend, sum(32, 41));
  assert.equal(s.previous.spend, sum(22, 31));
  assert.equal(s.delta.spend, sum(32, 41) / sum(22, 31) - 1);
  assert.equal(s.comparable, true);
});

test("a one-day range in the middle of the data compares with the day before", () => {
  const s = summary(year, { from: "2027-03-01", to: "2027-03-01" });
  assert.equal(s.current.spend, 60);
  assert.equal(s.previous.spend, 59);
  assert.equal(s.previousTo, "2027-02-28");
});

test("a range that matches a preset gives the same summary as the preset", () => {
  const preset = summary(year, 30);
  const range = summary(year, { from: "2027-03-02", to: "2027-03-31" });
  assert.deepEqual(range, preset);
});

test("delta is null when the previous window starts before the data", () => {
  const s = summary(year, { from: "2027-01-05", to: "2027-01-14" });
  assert.equal(s.comparable, false);
  assert.ok(Object.values(s.delta).every((d) => d === null));
  assert.equal(s.current.spend, sum(5, 14));
});

test("series, platforms and campaigns honour an arbitrary window", () => {
  const range = { from: "2027-02-27", to: "2027-03-02" };
  assert.deepEqual(series(year, range).map((d) => d.date), ["2027-02-27", "2027-02-28", "2027-03-01", "2027-03-02"]);
  assert.equal(byPlatform(year, range)[0].spend, sum(58, 61));
  const t = campaignTable([{ id: "C1", name: "One", platform: "Meta", status: "active" }], year, range);
  assert.equal(t.items[0].spend, sum(58, 61));
});
