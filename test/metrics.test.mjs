import { test } from "node:test";
import assert from "node:assert/strict";
import { totals, window, delta, summary, series, byPlatform, campaignTable, shiftDate } from "../src/metrics.mjs";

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
