# Environment Variables Reference

Template files committed to the repository:

- Root workspace: [`.env.example`](../../.env.example)
- Storefront app: [`apps/storefront/.env.example`](../../apps/storefront/.env.example)
- Admin app: [`apps/admin/.env.example`](../../apps/admin/.env.example)

Runtime validation is centralized in [`packages/config/src/env.ts`](../../packages/config/src/env.ts). Never commit `.env`, `.env.local`, or `.env.*.local` files.

---

## 1. Active Variables (Phase 12.0)

| Variable                         | Scope               |  Required   | Default                                   | Description                                                                                                                             |
| -------------------------------- | ------------------- | :---------: | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                       | Runtime             |    Auto     | `development` / `production`              | Controls Next.js mode and fail-closed gating of dev persistence & preview routes                                                        |
| `JERSEYTZ_ENV`                   | Server              |  Optional   | Derived from `NODE_ENV`                   | Explicit runtime stage (`development`, `test`, `staging`, `production`)                                                                 |
| `NEXT_PUBLIC_SITE_URL`           | Storefront (Public) | Prod Build  | `http://127.0.0.1:3000` (dev)             | Public canonical origin used for `metadataBase`, Open Graph URLs, `robots.txt`, and `sitemap.xml`                                       |
| `NEXT_PUBLIC_ADMIN_URL`          | Admin (Public)      |  Optional   | `http://127.0.0.1:3001`                   | Base origin for the administrative application                                                                                          |
| `JERSEYTZ_STOREFRONT_URL`        | Admin (Server)      |  Optional   | `http://127.0.0.1:3000`                   | Storefront target URL used by the "View store" link and preview helpers in Admin                                                        |
| `JERSEYTZ_ADMIN_PREVIEW`         | Admin (Server)      | Dev Preview | Unset (`false`)                           | Set to `'1'` **only** in local `development` to unlock unauthenticated staff role preview. **Fatal error if set in staging/production** |
| `JERSEYTZ_SIMULATE_PAYMENTS`     | Storefront (Server) |  Optional   | Enabled in `development` unless `'false'` | Controls simulated checkout/payment endpoints in local development. **Fatal error if `'true'` in staging/production**                   |
| `JERSEYTZ_DEV_DATA_DIR`          | Server (Dev/Test)   |  Optional   | `<repo-root>/.dev-data`                   | Absolute path override for `@jerseytz/dev-persistence` JSON files (used for Playwright test isolation)                                  |
| `JERSEYTZ_CATALOGUE_DIR`         | Server (Legacy)     |  Optional   | Fallback alias                            | Deprecated alias for `JERSEYTZ_DEV_DATA_DIR` preserved for backward compatibility                                                       |
| `JERSEYTZ_STOREFRONT_PUBLIC_DIR` | Admin (Server)      |  Optional   | `<repo-root>/apps/storefront/public`      | Absolute path override for inspecting static storefront media assets in local development                                               |
| `NEXT_PUBLIC_POSTHOG_KEY`        | Storefront (Public) |  Optional   | Unset (disabled)                          | Optional PostHog project write key (PII-sanitized behavioural analytics; no-op when unset)                                              |
| `NEXT_PUBLIC_POSTHOG_HOST`       | Storefront (Public) |  Optional   | Unset                                     | Optional PostHog ingest origin added to `connect-src` in `Content-Security-Policy-Report-Only`                                          |

---

## 2. Planned Backend Variables (Reserved for Phase 12.1+)

Documented in `.env.example` as commented placeholders for upcoming phases (not consumed until `apps/api` is introduced):

- `NEXT_PUBLIC_API_URL` / `PORT` (`3002`) — Phase 12.1 NestJS API origin
- `DATABASE_URL` — Phase 12.1 PostgreSQL 16 connection string
- `REDIS_URL` — Phase 12.1 Redis 7 connection string
- `STAFF_SESSION_SECRET` / `CUSTOMER_SESSION_SECRET` — Phases 12.2 & 12.4 session signing secrets
- `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL` — Phase 12.6 Cloudflare R2 media storage
- `PAYMENT_GATEWAY_PROVIDER`, `PAYMENT_WEBHOOK_SECRET` — Phase 12.5 Tanzania payment integration
