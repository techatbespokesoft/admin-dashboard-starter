import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.mjs";

let server;
let base;

before(async () => {
  server = createApp();
  await new Promise((ok) => server.listen(0, ok));
  base = `http://localhost:${server.address().port}`;
});

after(() => server.close());

test("serves the app shell", async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /<main id="view"/);
});

test("summary, series, platforms, campaigns and users respond with JSON", async () => {
  for (const path of ["summary", "series?days=7", "platforms", "campaigns?q=1&sort=cpm&dir=asc", "users"]) {
    const res = await fetch(`${base}/api/${path}`);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get("content-type"), /json/);
    await res.json();
  }
});

test("days are clamped to the supported range", async () => {
  const s = await (await fetch(`${base}/api/series?days=9999`)).json();
  assert.equal(s.length, 90);
});

test("unknown API paths are 404 and path traversal is refused", async () => {
  assert.equal((await fetch(`${base}/api/nope`)).status, 404);
  const res = await fetch(`${base}/..%2fpackage.json`);
  assert.notEqual(res.status, 200);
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
  const app = createApp(data);
  await new Promise((ok) => app.listen(0, ok));
  try {
    const res = await fetch(`http://localhost:${app.address().port}/api/campaigns.csv?platform=Meta&sort=spend&dir=asc`);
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
