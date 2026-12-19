import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Reads the colour tokens from public/styles.css and checks WCAG 2 contrast for every text pair,
// in the light theme (:root) and the dark theme (:root overridden by [data-theme="dark"]).
const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");

function block(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block missing`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function rgb(value, name) {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  assert.ok(hex, `${name} should be a hex colour, got ${value}`);
  const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join("") : hex[1];
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
}

function luminance([r, g, b]) {
  const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [text, background] pairs as they are used in the stylesheet.
const PAIRS = [
  ["--text", "--bg"],
  ["--text", "--surface"],
  ["--text", "--track"],
  ["--muted", "--bg"],
  ["--muted", "--surface"],
  ["--ok", "--surface"],
  ["--ok", "--ok-bg"],
  ["--warn", "--warn-bg"],
  ["--danger", "--surface"],
  ["--danger", "--danger-bg"],
  ["--on-signal", "--signal"],
  ["--nav-text", "--nav-bg"],
  ["--nav-link", "--nav-bg"],
  ["--nav-muted", "--nav-bg"],
  ["--tip-text", "--tip-bg"],
];

const light = block(":root");
const themes = { light, dark: { ...light, ...block('[data-theme="dark"]') } };

test("the dark theme only overrides tokens that the light theme defines", () => {
  for (const name of Object.keys(block('[data-theme="dark"]'))) assert.ok(name in light, name);
});

test("contrast helper matches known WCAG values", () => {
  assert.equal(contrast([0, 0, 0], [255, 255, 255]), 21);
  assert.equal(contrast([119, 119, 119], [119, 119, 119]), 1);
});

for (const [theme, tokens] of Object.entries(themes)) {
  test(`${theme} theme: text and background pairs reach 4.5:1`, () => {
    for (const [fg, bg] of PAIRS) {
      const ratio = contrast(rgb(tokens[fg], fg), rgb(tokens[bg], bg));
      assert.ok(ratio >= 4.5, `${theme} ${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
    }
  });
}
