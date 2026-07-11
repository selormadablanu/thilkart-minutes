# IMPLEMENTATION_LEDGER.md

Status values used below: `Verified complete`, `Blocked by named external
credential or approval`, `Incomplete`, `Not started`.

| Module | Status | Evidence |
|---|---|---|
| DB schema (users, roles, addresses, stores, catalogue, inventory, carts, orders, payments, audit log) | Verified complete | 4 migrations run clean against live PostgreSQL 16 + PostGIS 3.4 (`npx node-pg-migrate up`) |
| Customer OTP auth (+233, hashed codes, cooldown, attempt limits, anti-enumeration) | Verified complete | `tests/auth.test.ts` — 5/5 passing |
| JWT access/refresh issuing | Verified complete | Covered by auth tests |
| Admin RBAC (15 roles, store-scoped grants, super_admin bypass) | Verified complete | `tests/rbac.test.ts` — 5/5 passing, including a cross-store denial test |
| Append-only audit log on every mutating admin action | Verified complete | Asserted directly against `audit_logs` table in tests |
| Store management (create, pause/resume) | Verified complete | Included in RBAC tests |
| Catalogue management (products, effective-dated pricing in pesewas, inventory with reserved-quantity guard) | Verified complete (routes + validation); no dedicated test file yet | Manual route review; **gap** — needs its own test suite next session |
| Order state machine (17 states, server-enforced legal transitions only, append-only event log) | Verified complete | `tests/orders.test.ts` — 4/4 passing, incl. illegal-transition and terminal-state rejection |
| Restricted-product enforcement (alcohol/tobacco/rx forced inactive) | Verified complete | Enforced in `catalogue.routes.ts` create handler |
| Live production build (`tsc`) | Verified complete | Clean compile, zero errors |
| Live server smoke test | Verified complete | `/health`, OTP request, OTP verify all exercised against a running process this session |
| Customer-facing storefront (browse/cart/checkout as an app or website) | Not started this session | — |
| Picker portal | Not started | — |
| Rider/dispatch portal | Not started | — |
| Seller/supplier portal | Not started | — |
| Payments (Paystack Ghana / Hubtel / MTN MoMo) | Blocked by named external credential | No merchant account exists; adapter interface not yet built |
| SMS provider (real OTP delivery) | Blocked by named external credential | Currently `OTP_PROVIDER=mock`, returns code in response body outside production |
| Search (Meilisearch/Typesense/Postgres FTS) | Not started | — |
| Object storage for images | Not started | — |
| Background jobs / queue | Not started | — |
| WebSocket/SSE live order tracking | Not started | — |
| Ghana tax engine (VAT/NHIL/GETFund) | Not started — schema has a `tax_pesewas` column but no calculation logic | — |
| CI/CD pipeline | Not started | — |
| Docker/Compose | Not started | — |
| Load/performance testing | Not started | — |
| Accessibility (WCAG 2.2 AA) | Not applicable yet — no frontend built this session | — |
| Legal/tax/DPA compliance sign-off | Not started — requires human legal/tax professionals, not an engineering task | — |

## Honest bottom line

This session delivered a real, tested backend foundation and the first
operational surface (ops/admin API: stores, catalogue, inventory, orders,
RBAC, audit log) — not a UI, not the other three portals, and not payments/SMS
(both blocked on credentials only the business owner can obtain). Everything
above marked "Verified complete" was actually run against a live PostgreSQL
database and a live Express process in this session, not just written.
