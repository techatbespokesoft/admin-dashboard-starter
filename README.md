# admin-dashboard-starter

An admin dashboard template with no build step: vanilla HTML, CSS and JavaScript in the browser, a
dependency-free Node server that serves a mock JSON API, and deterministic fake data. Fork it, replace
the data module with your API, keep the pages.

## Purpose

A starting point for internal tools and client dashboards that need KPIs, a trend chart, a sortable
and searchable table, a user list and a settings form, without pulling in a framework.

## Features

- Overview: four KPIs with period-over-period change, daily spend chart with hover readout, spend by
  platform, top campaigns.
- Campaigns: search, platform filter, column sort, pagination (server side), CSV export of the
  current view.
- Users: role and status list.
- Settings: form saved on the server, admin only.
- Sign-in page with a cookie session and two roles (admin, viewer).
- Period presets (7, 30, 45 days) and a custom start and end date, remembered per browser.
- Light and dark theme, following the system setting until you pick one.
- Responsive down to 390 px with a slide-in menu. Respects reduced motion.
- Fake data is seeded, so every run and screenshot is identical.

## Install

Requires Node.js 20 or later.

```bash
git clone https://github.com/techatbespokesoft/admin-dashboard-starter.git
cd admin-dashboard-starter
npm install   # dev tools only; the app has no runtime dependencies
npm start
```

Open `http://localhost:5173/` and sign in with a demo account. Set `PORT` to change the port.

## Sign-in and roles

| Username | Password | Role |
|---|---|---|
| `admin` | `admin-demo` | admin: every page, can read and save Settings |
| `viewer` | `viewer-demo` | viewer: every page except Settings |

These accounts are for the demo only. The passwords are public, so replace the list in
`src/auth.mjs` (or load users from your own store) before you put the app anywhere real.

- Passwords are hashed with scrypt; plain passwords are not kept after startup.
- The session is an HMAC-SHA256 signed cookie (`session`, HttpOnly, SameSite=Lax, 8 hours).
- Set `SESSION_SECRET` to a long random string to keep sessions across restarts. Without it the
  server picks a random secret per process, so everyone is signed out on restart.
- Behind HTTPS, add `Secure` to the cookie in `sessionCookie()`.
- Unauthenticated page requests redirect to `/signin`; API requests return 401.
- Viewers get 403 from `/api/settings` and `/settings`, and the Settings link is hidden for them.

## CSV export

The Export CSV button on the Campaigns page downloads every campaign that matches the current
search, platform, sort and period or date range (no pagination). The file follows RFC 4180: cells with commas,
quotes or line breaks are quoted, and quotes are doubled. Text cells starting with `=`, `+`, `-` or
`@` get a leading single quote so spreadsheet apps do not run them as formulas.

## Date range

The top bar has period presets and two date inputs. Picking a preset fills in the dates; editing a
date switches the selector to Custom. A range must have both dates, start on or before the end,
fall inside the data (see `GET /api/range`) and span at most 366 days. The browser shows the
problem next to the inputs and keeps the last valid range; the server applies the same rules and
answers 400 with an `error` message.

Every data route takes either `days` or `from` and `to` (`YYYY-MM-DD`, both included). The KPI
changes compare with the previous window of the same length, which ends the day before `from`.
When that window starts before the first day of data, the summary returns `comparable: false`
and null deltas instead of a change against a partial window.

## Themes

`public/styles.css` defines every colour as a custom property in `:root` (light) and overrides the
same names in `[data-theme="dark"]`. The palette follows bespoke-ui: ink `#122728` and signal
green `#00ff5e`. The font stack starts with Space Grotesk, used when it is installed or when you
self-host it with `@font-face`, and falls back to the system font.

`public/theme.js` runs in the page head on the dashboard, sign-in and 403 pages. It applies the
theme saved under `theme` in `localStorage`, or the `prefers-color-scheme` setting when nothing is
saved, and wires every `[data-theme-toggle]` button. `test/contrast.test.mjs` reads the tokens and
fails if any text and background pair drops below 4.5:1 in either theme, so run `npm test` after
changing a colour.

## Security

The server hardens every request without extra dependencies (`src/http.mjs`):

- Headers on every response: a Content-Security-Policy that allows only same-origin scripts,
  styles, images, fonts and fetches, with no `unsafe-inline` and `frame-ancestors 'none'`;
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY`,
  `Permissions-Policy` (camera, microphone, geolocation, payment, USB off) and
  `Cross-Origin-Opener-Policy: same-origin`. Pages carry no inline script, style element or style
  attribute; set styles from JavaScript through `element.style` if you add any.
- Request bodies are read up to 1 MB; larger bodies get 413. Malformed JSON, or JSON that is not
  an object, gets 400.
- `__proto__`, `constructor` and `prototype` are refused with 400 as body keys and as filter
  values (`sort`, `platform`, `dir`). Use `safeKey()` for any new input that becomes an object
  key or lookup.
- Unknown errors are logged with `createApp(data, { log })` (default `console.error`) and the
  client gets `{"error":"internal error"}` with status 500, never a stack trace.

## API

All routes except sign-in need a session cookie.

| Endpoint | Query | Returns |
|---|---|---|
| `GET /api/range` | | First and last date of the data, longest custom span (`maxDays`) |
| `GET /api/summary` | `days` (1-45) or `from, to` | Totals for the window and the previous window, relative change |
| `GET /api/series` | `days` (1-90) or `from, to` | Daily spend, clicks, impressions |
| `GET /api/platforms` | `days` or `from, to` | Totals and share of spend by platform |
| `GET /api/campaigns` | `days` or `from, to`; `q, platform, sort, dir, page, size` | Paginated campaign table |
| `GET /api/campaigns.csv` | `days` or `from, to`; `q, platform, sort, dir` | All matching campaigns as a CSV attachment |
| `GET /api/users` | | User list |
| `GET /api/me` | | Signed-in user: username, name, role |
| `GET /api/settings` | | Workspace settings (admin) |
| `PUT /api/settings` | JSON `org, currency, budget` | Saves and returns the settings (admin) |
| `POST /api/signin` | form `username, password, next` | Sets the session cookie, redirects to `next` |
| `POST /api/signout` | | Clears the cookie, redirects to `/signin` |

Example:

```bash
curl -c jar -d username=admin -d password=admin-demo http://localhost:5173/api/signin
curl -b jar "http://localhost:5173/api/campaigns?q=search&sort=cpm&dir=asc&size=5"
curl -b jar -OJ "http://localhost:5173/api/campaigns.csv?platform=Meta&sort=spend"
curl -b jar "http://localhost:5173/api/summary?from=2027-01-01&to=2027-01-15"
```

## Use your own data

Replace `generate()` in `src/data.mjs` with code that returns the same shape (`campaigns`, `daily`,
`users`), or point the routes in `src/server.mjs` at your database. The aggregation functions in
`src/metrics.mjs` work on any array of daily rows with `date, campaign, platform, spend, impressions,
clicks, conversions`.

## Development

```bash
npm run lint
npm test
npm run smoke:ui   # UI smoke test, needs Chromium: npx playwright install chromium
```

The UI smoke test starts the server on a free port, signs in as admin and as viewer, and opens
every page (sign-in, overview, campaigns, users, settings, 403) at 390 and 1440 px in light and
dark. It fails on page errors, console errors (including Content-Security-Policy violations),
HTTP 5xx, `NaN` or `undefined` in the page text, or horizontal overflow. CI runs it in its own
job.

## Roadmap

- Optional Postgres adapter: read `campaigns`, `daily` and `users` from a database when
  `DATABASE_URL` is set, keeping the fake data as the default.
- Audit log page for admins: who signed in and who changed Settings, kept in memory like the
  settings, with the same CSV export.
