import { test } from "node:test";
import assert from "node:assert/strict";
import { generate } from "../src/data.mjs";

test("same seed gives identical data, different seed differs", () => {
  assert.deepEqual(generate({ seed: 7 }), generate({ seed: 7 }));
  assert.notDeepEqual(generate({ seed: 7 }).daily[0], generate({ seed: 8 }).daily[0]);
});

test("shape and ranges are sane", () => {
  const d = generate({ days: 30, campaigns: 8, users: 5 });
  assert.equal(d.campaigns.length, 8);
  assert.equal(d.users.length, 5);
  assert.equal(d.users[0].role, "admin");
  for (const r of d.daily) {
    assert.ok(r.spend > 0 && r.impressions > 0 && r.clicks <= r.impressions && r.conversions <= r.clicks);
  }
  assert.equal(d.daily.at(-1).date, "2027-01-31");
});

test("paused campaigns stop spending in the last 14 days", () => {
  const d = generate();
  const paused = new Set(d.campaigns.filter((c) => c.status === "paused").map((c) => c.id));
  assert.ok(paused.size > 0);
  assert.ok(!d.daily.some((r) => paused.has(r.campaign) && r.date > "2027-01-17"));
});
