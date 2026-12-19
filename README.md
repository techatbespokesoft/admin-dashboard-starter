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
- Period selector (7, 30, 45 days), remembered per browser.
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
search, platform, sort and period (no pagination). The file follows RFC 4180: cells with commas,
quotes or line breaks are quoted, and quotes are doubled. Text cells starting with `=`, `+`, `-` or
`@` get a leading single quote so spreadsheet apps do not run them as formulas.

## API

All routes except sign-in need a session cookie.

| Endpoint | Query | Returns |
|---|---|---|
| `GET /api/summary` | `days` (1-45) | Totals for the window and the previous window, relative change |
| `GET /api/series` | `days` (1-90) | Daily spend, clicks, impressions |
| `GET /api/platforms` | `days` | Totals and share of spend by platform |
| `GET /api/campaigns` | `days, q, platform, sort, dir, page, size` | Paginated campaign table |
| `GET /api/campaigns.csv` | `days, q, platform, sort, dir` | All matching campaigns as a CSV attachment |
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
```

## Roadmap

- Date range picker with custom start and end.
- Dark theme using the same tokens.
