import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, toCsv } from "../src/csv.mjs";

test("cells are quoted only when needed and quotes are doubled", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("two\nlines"), '"two\nlines"');
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(12.5), "12.5");
});

test("text that a spreadsheet would run as a formula is neutralised", () => {
  for (const s of ["=1+1", "+1", "-1", "@SUM(A1)"]) assert.equal(csvCell(s), `'${s}`);
  assert.equal(csvCell("=HYPERLINK(\"x\",\"y\")"), "\"'=HYPERLINK(\"\"x\"\",\"\"y\"\")\"");
  assert.equal(csvCell(-3), "-3");
});

test("rows end with CRLF and use the given getters", () => {
  const out = toCsv([{ a: 1, b: "x" }], [["a", "A"], ["b", "B", (r) => r.b.toUpperCase()]]);
  assert.equal(out, "A,B\r\n1,X\r\n");
});
