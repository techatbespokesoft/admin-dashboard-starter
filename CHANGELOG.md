# Changelog

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow semantic
versioning.

## Unreleased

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
