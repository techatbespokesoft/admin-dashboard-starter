import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { BODY_LIMIT, HttpError, assertSafeKeys, isUnsafeKey, readBody, safeKey } from "../src/http.mjs";
import { parseCookies } from "../src/auth.mjs";

const request = (text, headers = { "content-type": "application/json" }) => Object.assign(Readable.from([Buffer.from(text)]), { headers });

const status = async (promise) => {
  try {
    await promise;
    return 200;
  } catch (err) {
    assert.ok(err instanceof HttpError);
    return err.status;
  }
};

test("readBody parses JSON objects and form bodies", async () => {
  assert.deepEqual(await readBody(request('{"a":1}')), { a: 1 });
  assert.deepEqual(await readBody(request("a=1&b=two", {})), { a: "1", b: "two" });
});

test("readBody limits the size, by header and by bytes read", async () => {
  assert.equal(BODY_LIMIT, 1024 * 1024);
  assert.equal(await status(readBody(request("{}", { "content-length": String(BODY_LIMIT + 1) }))), 413);
  assert.equal(await status(readBody(request(JSON.stringify({ a: "x".repeat(20) })), 10)), 413);
});

test("readBody refuses malformed JSON and non-object bodies with 400", async () => {
  for (const text of ["{", "nope", "", "null", "[1]", "3"]) assert.equal(await status(readBody(request(text))), 400, text);
});

test("prototype keys are refused at any depth", async () => {
  assert.ok(isUnsafeKey("__proto__") && isUnsafeKey("constructor") && isUnsafeKey("prototype"));
  assert.ok(!isUnsafeKey("proto") && !isUnsafeKey("org"));
  assert.equal(safeKey("spend"), "spend");
  assert.throws(() => safeKey("constructor", "sort"), /sort is not allowed/);
  assert.throws(() => assertSafeKeys({ a: [{ b: { __proto__: null, prototype: 1 } }] }), HttpError);
  assert.equal(await status(readBody(request('{"a":{"__proto__":{"x":1}}}'))), 400);
  assert.equal(await status(readBody(request("constructor=1", {}))), 400);
});

test("cookie parsing skips prototype keys", () => {
  const out = parseCookies("__proto__=x; constructor=y; session=abc");
  assert.deepEqual(Object.keys(out), ["session"]);
  assert.equal(Object.getPrototypeOf(out), Object.prototype);
});
