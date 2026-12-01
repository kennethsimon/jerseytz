# 13 — Production Readiness Assessment, Infrastructure & Go-Live Checklist

---

## 1. Explicit Scoring Rubric (`0–10`)

- **`9.0 – 10.0` (Production-Grade):** Complete, tested, secure, scalable, zero mock/local-JSON dependencies.
- **`7.0 – 8.9` (Strong Foundation / Minor Gaps):** Feature-complete UI and domain logic; needs standard backend wiring or minor hardening.
- **`4.0 – 6.9` (Partial / Dev-Only):** Works in local development simulation, but lacks production persistence, live external adapters, or test coverage.
- **`0.0 – 3.9` (Pre-Production / Blocked):** Critical production infrastructure (DB, Auth, Live Payments) does not exist yet.

---

## 2. Category-by-Category Readiness Scores (`16` Categories)

| # | Category | UI & Domain Logic (`0–10`) | Local Dev Functionality (`0–10`) | Production Launch Readiness (`0–10`) | Evidence Summary |
| :-: | --- | :---: | :---: | :---: | --- |
| 1 | **Storefront Browsing, Search & PDP** | `9.2` | `8.8` | `4.5` | Rich UI, filters, personalization preview; prod blocked by `NODE_ENV` gate, sample copy (`REM-009`), & image rights (`REM-008`) |
| 2 | **Shopping Bag, Checkout & Order Tracking** | `9.0` | `8.8` | `3.5` | Accurate TZ location quoting & promo engine; prod blocked by simulated checkout/tracking endpoints |
| 3 | **Customer Authentication & Account Portal** | `8.8` | `5.0` *(`/dev/account`)* | `1.5` | Full UI & interfaces built, but `AuthenticationService` & `AccountService` are `undefined` (`REM-004`) |
| 4 | **Admin Catalogue, Taxonomy & Media** | `9.0` | `9.0` | `3.5` | Complete CRUD, SKU/team validation, magic-byte check; needs PostgreSQL + Cloudflare R2 (`REM-002`, `REM-008`) |
| 5 | **Admin Inventory, Locations & Stock Counts** | `9.2` | `9.2` | `3.5` | Multi-location transfers, blind/guided counts, CSV I/O tested; needs PostgreSQL row-level locking |
| 6 | **Admin Orders, Personalization & Fulfillment** | `9.3` | `9.2` | `3.5` | End-to-end draft, print QC/rework, partial dispatch, packing slips, returns & restock verified |
| 7 | **Admin Customers, Segments & Support** | `9.0` | `9.0` | `3.5` | `+255` normalization, dynamic segments, internal-note stripping verified; `/contact` stub needs wiring (`REM-013`) |
| 8 | **Payments, Refunds & Statement Reconciliation** | `9.0` | `8.5` | `1.5` | Complete admin workflows & retry logic, but `0%` live TZ payment gateway or signed webhook code (`REM-005`) |
| 9 | **Delivery Zones, Rates & Shipments** | `9.0` | `9.0` | `4.0` | Overlap-checked TZ zones, deterministic rate matching, courier tracking states ready for DB persistence |
| 10 | **Discounts, Marketing & Storefront CMS** | `9.0` | `9.0` | `3.5` | BXGY, flash-sale expiry, draft/publish CMS, revisions & loop-safe redirects tested; needs DB + `revalidateTag` |
| 11 | **Analytics & Business Reporting** | `9.3` | `9.2` | `4.0` | `27` EAT-timezone metrics, transparent COGS coverage, custom reports & safe CSV; needs SQL rollups for scale |
| 12 | **Staff RBAC, Security & Store Settings** | `9.2` | `8.5` | `2.5` | `74` permissions, owner guards & redacted audit logs built; needs Staff Auth/MFA (`REM-003`) & API guards on older routes (`REM-007`) |
| 13 | **Technical Architecture & Type Safety** | `8.8` | `8.5` | `5.0` | `0` `tsc` errors, `0` `any`; needs `pnpm` workspace unification, lockfile (`REM-006`), ESLint (`REM-016`), & cross-app decoupling |
| 14 | **Security & Privacy Controls** | `8.5` | `8.2` | `3.0` | Fail-closed dev gates, CSRF `Origin` checks, `0` `npm audit` vulns in `admin/`; needs Auth, rate limits, & CSP/HSTS headers |
| 15 | **Performance, Accessibility & SEO** | `8.8` | `8.5` | `5.5` | Self-hosted fonts, custom zero-dep SVG charts + `<details>` tables; fix static `sitemap.ts` (`REM-012`) & photo test |
| 16 | **Automated Testing & CI Readiness** | `7.5` | `7.5` | `3.5` | `35/35` admin domain tests pass in `356ms`; lacks storefront unit tests, DB concurrency tests, & Playwright E2E |
| — | **Composite Platform Average** | **`9.1 / 10`** | **`8.4 / 10`** | **`2.8 / 10`** *(weighted by P0 launch blockers)* | **UI & Domain Layer Ready; Backend & Infrastructure Layer Required** |

---

## 3. Target Cloud Infrastructure & Environment Strategy

### 3.1 Environment Matrix (`local` vs `staging` vs `production`)
| Capability | `local` (`APP_ENV=local`) | `staging` (`APP_ENV=staging`) | `production` (`APP_ENV=production`) |
| --- | --- | --- | --- |
| **Storefront & Admin Hosting** | `localhost:3000` / `:3001` | Vercel Preview / Staging (`staging.jerseytz.co.tz`, `admin-staging.jerseytz.co.tz` behind Cloudflare Access) | Vercel Production (`jerseytz.co.tz`, `admin.jerseytz.co.tz`) |
| **NestJS API & BullMQ Worker** | Local Docker Compose | Railway / Fly.io / Cloud Run (`fra1` or `jnb1` low-latency to East Africa) | Managed Multi-AZ Containers (`>= 2` API replicas + dedicated Worker) |
| **PostgreSQL 16** | Docker `postgres:16` | Isolated Staging DB (Neon / Supabase / RDS) with synthetic PII-free seed | Managed HA PostgreSQL 16 (PITR continuous WAL archiving, `RPO < 5 min`, `RTO < 30 min`) |
| **Redis 7** | Docker `redis:7` | Isolated Staging Redis | Managed TLS Redis (BullMQ persistence `appendonly yes`) |
| **Media Storage** | Local MinIO or R2 dev bucket | `jerseytz-staging-media` (R2) | `jerseytz-prod-media` (R2 + `media.jerseytz.co.tz` CDN) |
| **Payments** | `SimulatedGatewayAdapter` | Aggregator Sandbox (Selcom / Snippe test credentials) | Live Aggregator Merchant Account + HMAC Webhook Secret |
| **Dev Preview Flags** | Allowed | **Boot-time fatal error if `JERSEYTZ_ADMIN_PREVIEW` or `JERSEYTZ_SIMULATE_PAYMENTS` set** | **Boot-time fatal error if set** |

### 3.2 Database Migration & Rollback Strategy
- All schema changes are committed as forward-only expand/contract SQL migrations in `apps/api/prisma/migrations/*`.
- CI runs `prisma migrate deploy` against a fresh PostgreSQL container + runs Testcontainers integration tests before merging to `main`.
- Pre-deployment hook takes an automated snapshot before applying production migrations. Destructive column drops happen one release after code stops reading the column.

---

## 4. Mandatory Go-Live Checklist

- [ ] **Architecture & Hygiene:** `pnpm` workspace unified (`pnpm-lock.yaml` committed), ESLint green, `0` cross-imports from `apps/storefront` into `apps/admin`.
- [ ] **Database & Concurrency:** PostgreSQL 16 live with PITR backups verified by a real restore drill; flash-sale `20`-concurrent-request oversell test green.
- [ ] **Authentication & RBAC:** Staff `Argon2id` + TOTP MFA enforced for Owner/Super Admin/Finance; `100%` of `/api/v1/admin/*` endpoints guarded by `@RequirePermissions` + `@LocationScope`; `JERSEYTZ_ADMIN_PREVIEW` startup assertion active.
- [ ] **Payments & Finance:** Live M-Pesa, Mixx by Yas, Airtel Money, HaloPesa, and Card transactions tested end-to-end with real small-value TZS orders + partial refund + statement reconciliation CSV test; Tanzania VAT settings signed off by finance/accounting.
- [ ] **Media & Legal:** `100%` of published jersey photos, campaign banners, brand marks, and club crests cleared for commercial use (`license_status = 'cleared'`); finalized Tanzania Terms of Service, Privacy Policy, and Return Policy published; all `"Sample prices / pending"` strings removed from PDP & Auth.
- [ ] **Security & Edge:** Cloudflare WAF + Redis rate limiters active; `CSP`, `HSTS`, `X-Frame-Options`, `Referrer-Policy` headers verified; `npm/pnpm audit --prod` shows `0` high/critical vulnerabilities.
- [ ] **Observability & Operations:** Sentry error tracking, OpenTelemetry structured request logs, `/health/ready` uptime alerts, BullMQ dead-letter alerts, and Dar es Salaam warehouse/print-station SOPs active.
