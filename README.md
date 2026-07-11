# ThilKart Minutes — Backend + Admin API (work in progress)

Ghana quick-commerce grocery platform. This delivery covers the **backend
foundation and the ops/admin API surface only** — see
`docs/IMPLEMENTATION_LEDGER.md` for exactly what is and isn't done, and
`docs/EXTERNAL_DEPENDENCIES.md` for what's blocked on business/legal inputs
rather than engineering.

## What's in this delivery

```
backend/          Node.js + TypeScript + Express + PostgreSQL/PostGIS API
  migrations/      4 migrations: enums, users/auth/addresses, stores/catalogue, carts/orders/payments
  src/             app code (auth, admin RBAC, stores, catalogue, orders)
  tests/           Jest + Supertest — 14 tests, all passing against a real DB
docs/              Audit, ledger, external-dependency, and known-issues docs
```

## Running it locally

Requires Node 18+, and a PostgreSQL 14+ instance with the PostGIS extension
available (`CREATE EXTENSION postgis;`).

```bash
cd backend
cp .env.example .env        # edit DATABASE_URL, JWT secrets
npm install
npm run migrate:up          # applies all 4 migrations
npm run seed                # inserts one SAMPLE store + product for local testing
npm run dev                 # starts the API on :4000
```

Run the test suite (needs its own reachable Postgres/PostGIS via `DATABASE_URL`):

```bash
npm test
```

All 14 tests passed in this session against a freshly installed
PostgreSQL 16 + PostGIS 3.4 instance.

## API surface delivered this session

- `POST /api/auth/otp/request`, `POST /api/auth/otp/verify` — Ghana (+233) OTP login
- `GET/POST /api/admin/stores`, `PATCH /api/admin/stores/:id/pause-state`
- `GET/POST /api/admin/catalogue/products`, price + inventory endpoints
- `GET /api/admin/orders`, `POST /api/admin/orders/:id/transition`
- `POST /api/admin/roles/grant` (super_admin only)

## Not in this delivery

Customer storefront, picker/rider/seller portals, payment/SMS live
integration, search, CI/CD, deployment config. See the ledger for the full
breakdown and what to prioritize next.
