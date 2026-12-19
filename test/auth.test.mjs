import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, signSession, readSession, parseCookies, safeNext, demoUsers, MAX_AGE } from "../src/auth.mjs";

test("passwords are salted scrypt hashes", () => {
  const a = hashPassword("pw");
  assert.match(a, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.notEqual(a, hashPassword("pw"));
  assert.ok(verifyPassword("pw", a));
  assert.ok(!verifyPassword("PW", a));
  assert.ok(!verifyPassword("pw", "plain"));
  assert.ok(demoUsers().every((u) => !("password" in u) && u.hash.startsWith("scrypt$")));
});

test("session tokens check signature and expiry", () => {
  const now = Date.UTC(2027, 0, 1);
  const t = signSession("admin", "s1", now);
  assert.equal(readSession(t, "s1", now), "admin");
  assert.equal(readSession(t, "s2", now), null);
  assert.equal(readSession(t, "s1", now + (MAX_AGE + 1) * 1000), null);
  assert.equal(readSession(`${t}x`, "s1", now), null);
  assert.equal(readSession(undefined, "s1", now), null);
});

test("cookie parsing and next-path guard", () => {
  assert.deepEqual(parseCookies("a=1; session=x.y"), { a: "1", session: "x.y" });
  assert.deepEqual(parseCookies("bad=%E0; ok=1"), { ok: "1" });
  assert.equal(safeNext("/#/users"), "/#/users");
  for (const bad of ["//evil.test", "https://evil.test", "/\\evil.test", undefined]) assert.equal(safeNext(bad), "/");
});
