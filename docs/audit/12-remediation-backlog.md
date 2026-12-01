# 12 — Prioritized Engineering Remediation Backlog

Machine-readable companion backlog: [remediation-backlog.json](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/docs/audit/remediation-backlog.json).

> **Phase 12.0 Update (`2026-12-01`):** Status column and annotations updated after executing Phase 12.0 (`chore/phase-12-monorepo-foundation`). All `P0` backend/database/IAM/payment items (`REM-001`–`REM-005`) remain honestly marked **`Pending`** for Phases 12.1–12.5.

### Sequencing Phases

1. **Phase A — Fix Before Backend (`Pre-Backend Hygiene`):** Completed in Phase 12.0 (`pnpm` workspace monorepo, lockfile, shared packages, ESLint 9, Prettier, boundary checks, baseline security hardening, Vitest + Playwright CI).
2. **Phase B — Fix During Backend (`Core NestJS + PostgreSQL Build`):** Database, IAM, API transport, RBAC enforcement in NestJS, R2 media, and payment gateway integration (`Phases 12.1–12.8`).
3. **Phase C — Fix Before Staging:** Redis rate limiting, HttpOnly guest order cookie, dynamic API-backed sitemap (`Phase 12.9`).
4. **Phase D — Fix Before Launch:** Licensed photography/crests clearance, removal of pre-launch sample copy on PDP/Auth, production SMS/Email/PostHog credentials (`Phase 12.10`).
5. **Phase E — Post-Launch Optimization:** Splitting monolithic `1,800`-line admin client files, PostgreSQL materialized analytics rollups, shared CSS cleanup.

---

## P0 — Critical Blockers (Cannot Run Production E-Commerce Without These)

### REM-001: Replace `NODE_ENV === 'development'` Cross-App File Readers with NestJS HTTP APIs

- **Phase 12.0 Status:** **Partially resolved** _(Cross-app imports eliminated — `55 -> 0`; shared DTOs extracted to `@jerseytz/contracts`; NestJS HTTP API transport still **Pending** for Phase 12.1–12.4)_
- **Priority / Severity:** `P0` / `Critical` | **Category:** Architecture & Data Persistence | **Sequencing:** `During backend`
- **Affected Modules & Files:** Storefront Catalogue, CMS & Checkout (`apps/storefront/lib/local-catalogue.ts`, `apps/storefront/lib/local-cms.ts`, `apps/storefront/lib/checkout/local-config.ts`, `apps/storefront/components/home/Storefront.tsx`)
- **Evidence:** Direct `../../admin/lib/*` imports have been 100% eliminated; in `NODE_ENV=production`, storefront still returns static fallbacks until `apps/api` is connected.
- **Recommended Next Step:** Introduce `@jerseytz/api-client` against NestJS `/api/v1/*` with `next: { tags: ['catalogue', 'cms-shell'] }` in Phases 12.1–12.3.

### REM-002: Migrate Local JSON Persistence to PostgreSQL 16 + Prisma Transactions

- **Phase 12.0 Status:** **Pending** _(Isolated into `@jerseytz/dev-persistence` behind `'server-only'` in Phase 12.0; PostgreSQL 16 migration scheduled for Phase 12.1)_
- **Priority / Severity:** `P0` / `Critical` | **Category:** Database & Concurrency | **Sequencing:** `During backend`
- **Affected Modules & Files:** All `11` repositories in `packages/dev-persistence/src/*/repository.ts`
- **Recommended Fix:** Implement the PostgreSQL 16 schema and atomic SQL reservation queries specified in `09-backend-blueprint.md`.

### REM-003: Implement Production Staff Authentication, TOTP MFA & Session Management

- **Phase 12.0 Status:** **Pending** _(Fail-closed production startup guards added in `@jerseytz/config`; real Argon2id + TOTP MFA scheduled for Phase 12.2)_
- **Priority / Severity:** `P0` / `Critical` | **Category:** Security & IAM | **Sequencing:** `During backend`
- **Affected Modules & Files:** `apps/admin/lib/access.ts`, `apps/admin/lib/settings/server.ts`
- **Recommended Fix:** Build NestJS `IamStaffModule` (`Argon2id`, TOTP MFA, `HttpOnly; Secure; SameSite=Strict` cookie `jtz_staff_sid`) + `/admin/login`, `/admin/mfa`, and `/admin/accept-invite`.

### REM-004: Implement Customer Authentication (`AuthenticationService`) & Live Account Portal (`AccountService`)

- **Phase 12.0 Status:** **Pending** _(Scheduled for Phase 12.4)_
- **Priority / Severity:** `P0` / `Critical` | **Category:** Customer Auth & Account | **Sequencing:** `During backend`
- **Affected Modules & Files:** `apps/storefront/lib/auth/service.ts`, `apps/storefront/lib/account/service.ts`, `apps/storefront/components/auth/AuthScreen.tsx`
- **Recommended Fix:** Implement NestJS `IamCustomerModule` + `CustomerAccountModule` (`GuestShoppingMerge` included).

### REM-005: Integrate Live Tanzania Payment Gateway Adapter & Signed Webhook Pipeline

- **Phase 12.0 Status:** **Pending** _(Scheduled for Phase 12.5)_
- **Priority / Severity:** `P0` / `Critical` | **Category:** Payments & Webhooks | **Sequencing:** `During backend`
- **Affected Modules & Files:** `apps/storefront/app/api/checkout/simulate/route.ts`, `apps/storefront/lib/checkout/payment-provider.ts`
- **Recommended Fix:** Implement `PaymentGatewayPort` for Selcom / Snippe / AzamPay + signed HMAC webhook pipeline.

---

## P1 — High-Priority Blockers

| ID          |   Phase 12.0 Status    | Title                                                                                                               | Sequencing         | Notes & Verification Evidence                                                                                                                                                                                                                                                             |
| ----------- | :--------------------: | ------------------------------------------------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **REM-006** |      **Resolved**      | Unify workspace into `pnpm` monorepo, commit lockfile & `.gitignore` `*.tsbuildinfo`                                | **Before backend** | `pnpm-workspace.yaml`, committed `pnpm-lock.yaml`, unified `next@16.4.6` & `react@19.3.1`, `.gitignore` updated; `pnpm install --frozen-lockfile` & `pnpm audit` (`0` vulnerabilities) pass                                                                                               |
| **REM-007** | **Partially resolved** | Enforce granular RBAC + location scope on every Admin API endpoint                                                  | **During backend** | Enforced across all `12` `/admin-api/*` handlers in `apps/admin` via `authorizeStaffApi()` (`apps/admin/lib/api-guard.ts`) + verified by `admin-api-rbac.test.mjs` & Playwright (`403`); NestJS controller guards pending Phase 12.2                                                      |
| **REM-008** |      **Pending**       | Migrate uploaded media to Cloudflare R2 + CDN & clear commercial image rights                                       | **Before launch**  | Scheduled for Phase 12.6 + commercial licensing sign-off                                                                                                                                                                                                                                  |
| **REM-009** |      **Pending**       | Remove pre-launch sample/pending disclaimers from PDP & Auth templates                                              | **Before launch**  | Scheduled for Phase 12.10 once real stock & policies are live                                                                                                                                                                                                                             |
| **REM-010** |      **Pending**       | Add Redis-backed API rate limiting (`@nestjs/throttler`)                                                            | **Before staging** | Scheduled for Phase 12.1 / 12.9 with Redis 7                                                                                                                                                                                                                                              |
| **REM-011** |      **Resolved**      | Configure HTTP Security Headers (`CSP`, `HSTS`, `X-Frame-Options`, `Referrer-Policy`) & storefront `next.config.ts` | **Before staging** | Implemented via `buildBaselineSecurityHeaders` (`@jerseytz/config`) in both `apps/storefront/next.config.ts` (`/faq -> /help` redirect, `poweredByHeader: false`, `no-referrer` on order token routes) and `apps/admin/next.config.ts`; verified in Playwright `prod-fail-closed.spec.ts` |
| **REM-012** |      **Pending**       | Make `app/sitemap.ts` dynamic against backend API & enforce `NEXT_PUBLIC_SITE_URL`                                  | **Before staging** | Scheduled for Phase 12.7 / 12.9                                                                                                                                                                                                                                                           |
| **REM-013** |      **Pending**       | Wire `/contact` page `ContactService` to NestJS Support Desk                                                        | **During backend** | Scheduled for Phase 12.4 / 12.8                                                                                                                                                                                                                                                           |
| **REM-014** |      **Resolved**      | Fix `check-published-photos.mjs` dev vs prod assertion & add Storefront + Playwright test suites                    | **Before backend** | `check-published-photos.mjs` passes in both `production` and `development` modes; `56` unit/domain/RBAC tests + `11` Playwright E2E/responsive/Axe tests + `.github/workflows/ci.yml` operational                                                                                         |

---

## P2 & P3 — Medium / Low-Priority Improvements

- **REM-015 (`Partially resolved`):** PDP JSON-LD `<script>` escaping is **Resolved** via `serializeSafeJsonLd` (`@jerseytz/domain`) + `Referrer-Policy: no-referrer` added on `/order-confirmation/*` and `/track-order/*`; moving `?token=...` into an `HttpOnly` signed order-access cookie remains **Pending** for Phase 12.4.
- **REM-016 (`Resolved`):** Root ESLint 9 flat config (`eslint.config.mjs`) with `@next/eslint-plugin-next`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`, and `no-restricted-imports` + Prettier (`.prettierrc.json`) configured and passing (`0` errors).
- **REM-017 (`Partially resolved`):** All `11` `body.payload as unknown` casts in `apps/admin/app/admin-api/{discounts,marketing,storefront}/route.ts` replaced with typed runtime boundary parsers (`0` `as unknown` casts remaining, enforced by `pnpm check:boundaries`); NestJS DTO validation pipes remain **Pending** for Phase 12.1.
- **REM-018 (`Partially resolved`):** Duplicate `apps/storefront/app/(orders)/order/confirmation/[reference]/page.tsx` replaced with `permanentRedirect` to `/order-confirmation/[reference]`; optional auto-collapse of admin sidebar below `1440px` on `/admin/storefront/homepage` remains **Pending**.
- **REM-019 (`Partially resolved`):** Global `@media (prefers-reduced-motion: reduce)` rule added to `apps/admin/app/admin.css` and WCAG AA issues fixed across Storefront & Admin; dynamic chunk-splitting of `>1,000`-line admin components remains **Pending** post-launch.
