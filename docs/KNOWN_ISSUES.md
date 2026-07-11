# KNOWN_ISSUES.md

- **Super-admin bootstrapping**: `POST /api/admin/roles/grant` requires an
  existing `super_admin` to call it — but the very first one can't be created
  this way. For now, the first super_admin must be inserted directly via SQL:
  `INSERT INTO user_roles (user_id, role) VALUES ('<uuid>', 'super_admin');`
  A proper one-time bootstrap CLI script is a near-term follow-up.
- **Catalogue/inventory routes have no dedicated test file yet** — they were
  manually verified by code review and via the seed script, but do not have
  the same automated coverage as auth/RBAC/orders. Should be next in line.
- **No rate limiting middleware yet** on OTP or any other route beyond the
  cooldown logic inside the OTP handler itself — a general rate-limit/CAPTCHA
  layer (per the brief's security section) is not implemented.
- **No refresh-token rotation endpoint** — refresh tokens are issued and
  stored hashed, but there's no `/api/auth/refresh` route to exchange one for
  a new access token yet.
- **Local Postgres/PostGIS was installed via apt inside this sandbox** purely
  to prove the migrations and tests actually run; a real deployment needs its
  own managed Postgres instance (with PostGIS) — connection string only,
  configured via `DATABASE_URL`.
- **This container's filesystem is temporary.** Anything not delivered to you
  as a file in this response will not persist to a future session — please
  keep the delivered ZIP/repo as the source of truth to re-upload next time.
