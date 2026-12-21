// UI smoke test: opens every page as admin and as viewer, at 390 and 1440 px, in light and dark.
// Fails on page errors, console errors, HTTP 5xx, "NaN" or "undefined" on screen, or a page wider
// than the viewport. Needs Chromium: `npx playwright install chromium`. Usage: npm run smoke:ui
import { chromium } from "playwright";
import { createApp } from "../src/server.mjs";

const WIDTHS = [390, 1440];
const THEMES = ["light", "dark"];
const ACCOUNTS = { admin: "admin-demo", viewer: "viewer-demo" };

// Each page: path, element that shows it has rendered, expected HTTP status of the document.
const PAGES = {
  admin: [
    { name: "overview", path: "/#/overview", ready: "#view .kpis" },
    { name: "campaigns", path: "/#/campaigns", ready: "#view table" },
    { name: "users", path: "/#/users", ready: "#view table" },
    { name: "settings", path: "/#/settings", ready: "#settings" },
  ],
  viewer: [
    { name: "overview", path: "/#/overview", ready: "#view .kpis" },
    { name: "campaigns", path: "/#/campaigns", ready: "#view table" },
    { name: "users", path: "/#/users", ready: "#view table" },
    { name: "403", path: "/settings", ready: "main.auth-card h1", status: 403 },
  ],
};

const server = createApp(undefined, { secret: "ui-smoke" });
await new Promise((ok) => server.listen(0, ok));
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch();
const failures = [];
let checked = 0;

/** Watches a page for errors. `expected` lists document statuses that are not failures. */
function watch(page, label) {
  const state = { expected: new Set() };
  page.on("pageerror", (err) => failures.push(`${label()}: page error: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    const status = /status of (\d{3})/.exec(text);
    if (status && state.expected.has(Number(status[1]))) return;
    failures.push(`${label()}: console error: ${text}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 500) failures.push(`${label()}: HTTP ${res.status()} ${res.url()}`);
  });
  return state;
}

async function inspect(page, label, theme) {
  const result = await page.evaluate(() => ({
    text: document.body.innerText,
    theme: document.documentElement.dataset.theme,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  checked += 1;
  const bad = /\b(NaN|undefined)\b/.exec(result.text);
  if (bad) failures.push(`${label}: "${bad[1]}" on screen`);
  if (result.theme !== theme) failures.push(`${label}: theme is ${result.theme}, expected ${theme}`);
  if (result.scrollWidth > result.clientWidth + 1) failures.push(`${label}: horizontal overflow (${result.scrollWidth} > ${result.clientWidth} px)`);
}

async function run() {
  for (const width of WIDTHS) {
    for (const theme of THEMES) {
      for (const [role, password] of Object.entries(ACCOUNTS)) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
        const page = await context.newPage();
        let where = "sign-in";
        const label = () => `${role} ${width}px ${theme} ${where}`;
        const state = watch(page, label);

        const signin = await page.goto(`${base}/signin`);
        if (signin.status() !== 200) failures.push(`${label()}: HTTP ${signin.status()}`);
        await page.waitForSelector("form.form");
        await inspect(page, label(), theme);
        await page.fill('input[name="username"]', role);
        await page.fill('input[name="password"]', password);
        await Promise.all([page.waitForURL(`${base}/`), page.click("form.form button")]);

        for (const target of PAGES[role]) {
          where = target.name;
          state.expected = new Set(target.status ? [target.status] : []);
          const res = await page.goto(`${base}${target.path}`);
          if (res && res.status() !== (target.status || 200)) failures.push(`${label()}: HTTP ${res.status()}`);
          try {
            await page.waitForSelector(target.ready, { timeout: 10000 });
            await page.waitForLoadState("networkidle");
          } catch {
            failures.push(`${label()}: ${target.ready} did not appear`);
            continue;
          }
          await inspect(page, label(), theme);
        }
        await context.close();
      }
    }
  }
}

try {
  await run();
} catch (err) {
  failures.push(`smoke run stopped: ${err.message}`);
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(`UI smoke failed (${failures.length}):\n${failures.map((f) => `- ${f}`).join("\n")}`);
  process.exit(1);
}
console.log(`UI smoke passed: ${checked} page views, ${WIDTHS.length} widths, ${THEMES.length} themes, ${Object.keys(ACCOUNTS).length} roles.`);
