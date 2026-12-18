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
