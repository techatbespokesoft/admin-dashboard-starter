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
- Campaigns: search, platform filter, column sort, pagination (server side).
- Users: role and status list.
- Settings: form saved to `localStorage`.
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

Open `http://localhost:5173/`. Set `PORT` to change the port.

## API

| Endpoint | Query | Returns |
|---|---|---|
| `GET /api/summary` | `days` (1-45) | Totals for the window and the previous window, relative change |
| `GET /api/series` | `days` (1-90) | Daily spend, clicks, impressions |
| `GET /api/platforms` | `days` | Totals and share of spend by platform |
| `GET /api/campaigns` | `days, q, platform, sort, dir, page, size` | Paginated campaign table |
| `GET /api/users` | | User list |

Example:

```bash
curl "http://localhost:5173/api/campaigns?q=search&sort=cpm&dir=asc&size=5"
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

- Sign-in page and role-based route guard.
- CSV export for the campaign table.
- Date range picker with custom start and end.
- Optional Postgres adapter for `src/data.mjs`.
- Dark theme using the same tokens.
