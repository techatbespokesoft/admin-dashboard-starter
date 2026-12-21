# Changelog

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow semantic
versioning.

## Unreleased

## [1.4.0] - 2026-12-21

### Added

- Security headers on every response: Content-Security-Policy (same-origin scripts and styles,
  no `unsafe-inline`, `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: same-origin`, `X-Frame-Options: DENY`, `Permissions-Policy` and
  `Cross-Origin-Opener-Policy: same-origin`.
- `src/http.mjs`: body reader with a 1 MB limit (413 past it), header list and key guard.
- UI smoke test (`npm run smoke:ui`, Playwright): every page as admin and viewer at 390 and
  1440 px in light and dark; fails on page or console errors, HTTP 5xx, `NaN` or `undefined` on
  screen, or horizontal overflow. Runs as its own CI job.

### Changed

- Malformed JSON and JSON bodies that are not an object answer 400.
- `__proto__`, `constructor` and `prototype` are refused with 400 as body keys (JSON and form)
  and as `sort`, `platform` or `dir` values; cookies with those names are ignored.
- Unknown errors are logged on the server and return `{"error":"internal error"}` with no
  stack trace. `createApp()` takes a `log` option.
- The platform bars set their width through the CSSOM instead of a style attribute.
- The client router only runs its own page names, so `#/constructor` opens the overview.

## [1.3.0] - 2026-12-19

### Added

- Custom date range: start and end date inputs in the top bar next to the period presets. The
  range is checked in the browser and on the server (both dates, start on or before end, inside
  the data, at most 366 days) and kept per browser.
- `from` and `to` on every data route, including `GET /api/campaigns.csv`. Bad input returns 400
  with a message. The CSV file name carries the range.
- `GET /api/range`: first and last date of the data and the longest span allowed.
- Summary reports the previous window of equal length (`previousFrom`, `previousTo`) and
  `comparable: false`, with null deltas, when that window starts before the data.
- Dark theme with a toggle on the dashboard, sign-in and 403 pages. The choice is saved in
  `localStorage` and defaults to the system setting.
- Contrast test: every text and background token pair reaches 4.5:1 in both themes.

### Changed

- All colours in `public/styles.css` are tokens aligned with the bespoke-ui palette (ink
  `#122728`, signal green `#00ff5e`). The font stack starts with Space Grotesk and falls back to
  the system font.
- The period is stored as `period` in `localStorage`; the old `days` value is read once.

## [1.2.0] - 2026-12-19

### Added

- Sign-in page with a cookie session: scrypt password hashes, HMAC-signed HttpOnly SameSite=Lax
  cookie, secret from `SESSION_SECRET`. Two demo users, `admin` and `viewer` (#2).
- Role guard: unauthenticated pages redirect to `/signin`, the API returns 401, and viewers get 403
  from Settings (#2).
- `GET /api/me`, `GET /api/settings` and `PUT /api/settings` (admin only).
- `GET /api/campaigns.csv` with the same filter and sort parameters as `/api/campaigns`, and an
  Export CSV button on the Campaigns page. Cells are RFC 4180 quoted and guarded against formula
  injection (#1).

### Changed

- Settings are saved on the server (in memory) instead of `localStorage`.

## [0.1.0] - 2026-12-18

### Added

- Overview, Campaigns, Users and Settings pages with a hash router.
- Node mock API: summary, series, platforms, campaigns, users.
- Seeded fake data generator and pure aggregation functions.
- Tests for data, metrics and API routes.
