# 12 — Prioritized Engineering Remediation Backlog

Machine-readable companion backlog: [remediation-backlog.json](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/docs/audit/remediation-backlog.json).

### Sequencing Phases
1. **Phase A — Fix Before Backend (`Pre-Backend Hygiene`):** Fast workspace, lockfile, `.gitignore`, and test script fixes (`~0.5 day`).
2. **Phase B — Fix During Backend (`Core NestJS + PostgreSQL Build`):** Database, IAM, API transport, RBAC enforcement, R2 media, and payment gateway integration.
3. **Phase C — Fix Before Staging:** Security headers, URL token hardening, storefront unit/Playwright tests, dynamic sitemap.
4. **Phase D — Fix Before Launch:** Licensed photography/crests clearance, removal of pre-launch sample copy on PDP/Auth, production SMS/Email/PostHog credentials.
5. **Phase E — Post-Launch Optimization:** Splitting monolithic `1,800`-line admin client files, PostgreSQL materialized analytics rollups, shared CSS cleanup.

---

## P0 — Critical Blockers (Cannot Run Production E-Commerce Without These)

### REM-001: Replace `NODE_ENV === 'development'` Cross-App File Readers with NestJS HTTP APIs
- **Priority / Severity:** `P0` / `Critical` | **Category:** Architecture & Data Persistence | **Sequencing:** `During backend`
- **Affected Modules & Files:** Storefront Catalogue, CMS & Checkout (`lib/local-catalogue.ts`, `lib/local-cms.ts`, `lib/checkout/local-config.ts`, `components/home/Storefront.tsx`)
- **Evidence:** `lib/local-catalogue.ts:12` and `lib/local-cms.ts:46` return `undefined` whenever `process.env.NODE_ENV !== 'development'`; `Storefront.tsx:3` imports `../../admin/lib/storefront/model`.
- **User / Business Impact:** In `NODE_ENV=production`, zero admin product updates, stock levels, CMS homepage changes, discounts, or maintenance settings appear on the live storefront.
- **Technical Root Cause:** Local MVP phase bridged two standalone Next.js apps by reading `admin/.catalogue/*.json` directly from disk in development.
- **Recommended Fix:** Extract shared DTOs to `packages/contracts` and update `lib/local-catalogue.ts`, `lib/local-cms.ts`, and `lib/checkout/local-config.ts` into HTTP API adapters against NestJS `/api/v1/*` with `next: { tags: ['catalogue', 'cms-shell'] }`.
- **Dependencies:** `REM-002` | **Effort:** `3 days` | **Verification:** Run `next build && next start` on storefront; publish product in admin; confirm product appears on storefront without rebuild.

### REM-002: Migrate `admin/.catalogue/*.json` Persistence to PostgreSQL 16 + Prisma Transactions
- **Priority / Severity:** `P0` / `Critical` | **Category:** Database & Concurrency | **Sequencing:** `During backend`
- **Affected Modules & Files:** All `11` repositories in `admin/lib/*/repository.ts` and `/admin-api/*/route.ts`
- **Evidence:** All operational state is stored in `admin/.catalogue/*.json` using local `.lock` files (`50 × 15ms` retries) and full-file `JSON.stringify` rewrites.
- **User / Business Impact:** Ephemeral container disks lose data on redeploy; concurrent checkouts across multiple instances risk overselling and lock contention.
- **Technical Root Cause:** Pre-backend local JSON persistence layer.
- **Recommended Fix:** Implement the `44`-table PostgreSQL 16 schema and atomic SQL reservation queries specified in `09-backend-blueprint.md`.
- **Dependencies:** Monorepo setup (`REM-006`) | **Effort:** `12–15 days` | **Verification:** Testcontainers PostgreSQL suite (`20` parallel checkouts for `3` remaining jerseys -> `0` oversells).

### REM-003: Implement Production Staff Authentication, TOTP MFA & Session Management
- **Priority / Severity:** `P0` / `Critical` | **Category:** Security & IAM | **Sequencing:** `During backend`
- **Affected Modules & Files:** `admin/lib/access.ts`, `admin/lib/settings/server.ts`, missing `/admin/login`, `/admin/mfa`, `/admin/accept-invite` screens
- **Evidence:** `admin/lib/access.ts:53` blocks all access unless `NODE_ENV === 'development' && JERSEYTZ_ADMIN_PREVIEW === '1'` and switches roles via unauthenticated dev cookie `jerseytz_dev_staff_id`.
- **User / Business Impact:** Staff cannot log in to `/admin` in staging or production.
- **Technical Root Cause:** Staff auth UI and backend session service were deferred to the production backend phase.
- **Recommended Fix:** Build NestJS `IamStaffModule` (`Argon2id`, TOTP MFA, `HttpOnly; Secure; SameSite=Strict` cookie `jtz_staff_sid`, invitation token emails) + `/admin/login`, `/admin/mfa`, and `/admin/accept-invite` pages; add CI check rejecting `JERSEYTZ_ADMIN_PREVIEW` in prod configs.
- **Dependencies:** `REM-002` | **Effort:** `4 days` | **Verification:** Supertest auth/MFA/lockout tests + Playwright staff login flow.

### REM-004: Implement Customer Authentication (`AuthenticationService`) & Live Account Portal (`AccountService`)
- **Priority / Severity:** `P0` / `Critical` | **Category:** Customer Auth & Account | **Sequencing:** `During backend`
- **Affected Modules & Files:** `lib/auth/service.ts` (`line 49`), `lib/account/service.ts` (`line 23`), `components/auth/AuthScreen.tsx` (`line 125`), `app/(account)/account/[[...segments]]/page.tsx`
- **Evidence:** Both service adapters are `undefined`; `/login` & `/register` show `"currently unavailable"`, and `GET /account` returns `307` -> `/login`.
- **User / Business Impact:** Customers cannot register, sign in, save addresses, track account order history, or open account support/return requests outside `/dev/account`.
- **Technical Root Cause:** Frontend interfaces were cleanly typed first awaiting backend auth transport.
- **Recommended Fix:** Implement NestJS `IamCustomerModule` + `CustomerAccountModule` (`GuestShoppingMerge` included) and bind concrete HTTP adapters in `lib/auth/service.ts` and `lib/account/service.ts`.
- **Dependencies:** `REM-002` | **Effort:** `4 days` | **Verification:** Playwright E2E registration -> OTP -> login -> guest bag merge -> `/account/orders`.

### REM-005: Integrate Live Tanzania Payment Gateway Adapter & Signed Webhook Pipeline
- **Priority / Severity:** `P0` / `Critical` | **Category:** Payments & Webhooks | **Sequencing:** `During backend`
- **Affected Modules & Files:** `app/api/checkout/simulate/route.ts`, `lib/checkout/payment-provider.ts`
- **Evidence:** Checkout posts to `/api/checkout/simulate`, generating `SIM-*` IDs (`404` in prod).
- **User / Business Impact:** Cannot collect real M-Pesa, Mixx by Yas, Airtel Money, HaloPesa, or Card payments.
- **Technical Root Cause:** Payment provider interface defined without live aggregator implementation.
- **Recommended Fix:** Implement `PaymentGatewayPort` for Selcom / Snippe / AzamPay + `POST /api/v1/webhooks/payments/:provider` with raw-body HMAC verification, timestamp replay window, `payment_webhook_events` deduplication, and BullMQ status fallback poller.
- **Dependencies:** `REM-002` | **Effort:** `5 days` | **Verification:** Sandbox STK push + signed webhook replay/tamper tests.

---

## P1 — High-Priority Blockers (Must Fix Before Staging / Launch)

| ID | Title | Category | Sequencing | Affected Files | Evidence & Root Cause | Recommended Fix | Effort |
| --- | --- | --- | --- | --- | --- | --- | :---: |
| **REM-006** | Unify workspace into `pnpm` monorepo, commit lockfile & `.gitignore` `*.tsbuildinfo` | Build & Hygiene | **Before backend** | `package.json`, `.gitignore`, `admin/package.json` | `npm audit` in `/` fails with `ENOLOCK`; `npx tsc` leaves untracked `tsconfig.tsbuildinfo`; Next/React versions drift (`^16.0.0` vs `16.4.6`) | Add `pnpm-workspace.yaml` (`apps/*`, `packages/contracts`), pin matching Next `16.4.6` / React `19.3.1`, commit `pnpm-lock.yaml`, add `*.tsbuildinfo` to `.gitignore` | `0.5d` |
| **REM-007** | Enforce granular `@RequirePermissions` + `@LocationScope` on every Admin API endpoint | Security (RBAC) | **During backend** | `admin/app/admin-api/{catalogue,inventory,orders,customers,payments,delivery,discounts,storefront}/route.ts` | Live `curl` showed `staff-support` cookie bypassed coarse `requireAdminPreview` on `/admin-api/discounts` (`400` instead of `403`) | Enforce `PermissionsGuard` + `LocationScopeGuard` on 100% of NestJS `/api/v1/admin/*` controllers | `2d` |
| **REM-008** | Migrate uploaded media to Cloudflare R2 + CDN & enforce `license_status = 'cleared'` | Media & Legal | **Before launch** | `public/images/README.md`, `app/catalogue-media/[key]/route.ts`, `admin/lib/catalogue/repository.ts` | Reference jersey WebPs & brand SVGs lack verified commercial rights; local disk uploads fail in serverless | Provision R2 + CDN, configure `next.config.ts` `images.remotePatterns`, replace reference photos/marks with licensed/own-shot assets | `3d` (+ content ops) |
| **REM-009** | Remove pre-launch sample/pending disclaimers from PDP & Auth templates | Storefront UX / Copy | **Before launch** | `components/products/PurchasePanel.tsx:106,170,203`, `app/products/[slug]/page.tsx:139,143`, `components/auth/AuthScreen.tsx:156,175` | Displays `"Product preview · Sample prices and sizes · Stock unverified"`, `"Return terms are pending"`, `"Terms and Privacy Policy are pending"` | Bind PDP stock badge, delivery summary, and return window dynamically from published API data; link `/terms` and `/privacy` on registration | `1d` |
| **REM-010** | Add Redis-backed API rate limiting (`@nestjs/throttler`) | Security | **Before staging** | Public auth, `/orders/track`, `/discounts/evaluate`, `/newsletter/subscribe`, `/support/contact` | Zero rate limiting on order lookup, promo evaluation, or auth forms | Configure per-IP and per-identifier Redis throttling + Cloudflare WAF | `1d` |
| **REM-011** | Configure HTTP Security Headers (`CSP`, `HSTS`, `X-Frame-Options`, `Referrer-Policy`) & root `next.config.ts` | Security | **Before staging** | Missing `next.config.ts` in `/`; `admin/next.config.ts` | Root exposes `X-Powered-By` and lacks security headers and `/faq -> /help` redirect | Create `next.config.ts` in storefront (`poweredByHeader: false`, security headers, `/faq -> /help` permanent redirect) and harden `admin/next.config.ts` (`frame-ancestors 'none'`) | `0.5d` |
| **REM-012** | Make `app/sitemap.ts` dynamic & enforce `NEXT_PUBLIC_SITE_URL` | SEO | **Before staging** | `app/sitemap.ts`, `app/layout.tsx` | `sitemap.ts` reads static `lib/catalogue.ts` and returns `[]` if `NEXT_PUBLIC_SITE_URL` is unset | Fetch `/api/v1/catalogue/sitemap-entries` (products, collections, teams, brands, CMS pages) and validate `NEXT_PUBLIC_SITE_URL` at build/startup | `0.5d` |
| **REM-013** | Wire `/contact` page `ContactService` to NestJS Support Desk | Functional | **During backend** | `lib/support/contact-service.ts`, `app/(support)/[page]/page.tsx` | `ContactService` is an unimplemented TypeScript interface | Connect `/contact` form to `POST /api/v1/support/contact` creating a real `SupportTicket` | `0.5d` |
| **REM-014** | Fix `scripts/check-published-photos.mjs` dev vs prod assertion & add Storefront + Playwright test suites | QA & CI | **Before backend / Before staging** | `scripts/check-published-photos.mjs` | Fails against `next dev` (`Missing bundled clubs photo`) because CMS mode renders `/images/collections/clubs.webp` | Align photo check with production build or both URL formats; add Vitest storefront unit tests + Playwright E2E suite | `3d` |

---

## P2 & P3 — Medium / Low-Priority Improvements

- **REM-015 (`P2`, Before staging):** Replace `?token=...` query string on `/order-confirmation/[ref]` and `/track-order/[ref]` with short-lived `HttpOnly` signed order-access cookie + `303` clean-URL redirect; escape `<` as `\u003c` in PDP JSON-LD `dangerouslySetInnerHTML`.
- **REM-016 (`P2`, Before backend):** Configure ESLint (`eslint.config.mjs` with `@next/eslint-plugin-next` and `typescript-eslint`) across workspace packages.
- **REM-017 (`P2`, During backend):** Replace all `11` `body.payload as unknown` casts in admin mutation handlers with strict Zod / `class-validator` DTO validation pipes.
- **REM-018 (`P2`, Before staging):** Consolidate duplicate `/order/confirmation/[reference]/page.tsx` into a `redirect('/order-confirmation/' + reference)` alias and auto-collapse admin sidebar on `/admin/storefront/homepage` below `1440px`.
- **REM-019 (`P3`, Post-launch):** Split monolithic admin client files (`SpecialtyAndReportsWorkspaces.tsx` `1,856`L, `StaffRolesActivityViews.tsx` `1,841`L, `OperationalWorkspaces.tsx` `1,195`L) into per-tab dynamic chunks and add global `@media (prefers-reduced-motion: reduce)` rule to `admin/app/admin.css`.
