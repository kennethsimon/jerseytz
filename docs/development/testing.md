# Testing & Verification Strategy

JerseyTZ uses a layered verification pyramid designed to run fast locally and deterministically in CI without external cloud credentials.

---

## 1. Architecture & Static Verification

```bash
pnpm check:boundaries   # Import graph, server-only isolation & zero `as unknown` casts
pnpm lint               # ESLint 9 across apps, shared packages, scripts & Playwright tests
pnpm format:check       # Prettier formatting check
pnpm typecheck          # TypeScript `tsc --noEmit` + `next typegen` across all 6 TS projects
```

---

## 2. Unit, Domain & Security Regression Suites (`pnpm test`)

`pnpm test` executes **`56` automated test suites/cases** across workspace packages and both applications in under `2 seconds`:

1. **`@jerseytz/contracts` (`packages/contracts/tests/contracts.test.ts` — Vitest):**
   - Verifies all `88` granular permissions, jersey size constants, public seed product sanitization (zero `costPrice`), and `PayloadValidationError` runtime validators.
2. **`@jerseytz/domain` (`packages/domain/tests/domain.test.ts` — Vitest):**
   - Verifies integer `TZS` math, VAT-inclusive/exclusive tax calculations, Tanzania NBS region/district/ward validation, `+255` phone normalization, print limits, stock clamping, flash-sale expiry, `serializeSafeJsonLd` XSS escaping, CSV formula injection neutralization, and internal support note filtering.
3. **`@jerseytz/config` (`packages/config/tests/config.test.ts` — Vitest):**
   - Verifies environment stage resolution, fatal rejection of `JERSEYTZ_ADMIN_PREVIEW=1` and `JERSEYTZ_SIMULATE_PAYMENTS=true` in staging/production, `JERSEYTZ_DEV_DATA_DIR` path validation, HTTP security headers (`CSP`, `HSTS`, `X-Frame-Options`), and `isSameOriginRequest` CSRF origin checks.
4. **`@jerseytz/dev-persistence` (`packages/dev-persistence/tests/persistence.test.ts` — Vitest):**
   - Verifies optimistic revision locking (`409 Conflict`) and binary magic-byte media upload validation (rejecting SVG/script payloads).
5. **`@jerseytz/storefront` (`apps/storefront/tests/storefront.test.ts` — Vitest):**
   - Verifies bag line identity (plain vs personalized jerseys), variant stock & `orderLimit` clamping, guest bag hydration sanitization, search normalization & shop facet filtering, Tanzania checkout validation & delivery quoting, cross-origin `403` rejection, and `NODE_ENV=production` fail-closed route behavior.
6. **`@jerseytz/admin` (`apps/admin/scripts/*.test.mjs` — Node `node:test`, `37` tests):**
   - Preserves all `35` comprehensive operational domain tests across dashboard, catalogue, inventory, orders, customers, payments, delivery, discounts/marketing/CMS, analytics/reports, and settings/RBAC, plus `2` dedicated `/admin-api/*` RBAC, location-scope, and payload-validation tests (`admin-api-rbac.test.mjs`).

---

## 3. Published Homepage Photo Verification (`pnpm test:photos`)

[`apps/storefront/scripts/check-published-photos.mjs`](../../apps/storefront/scripts/check-published-photos.mjs) verifies that all five core collection/campaign assets (`clubs`, `national`, `retro`, `lifestyle`, `promo`) render in homepage HTML and return `HTTP 200` with `image/*` content-type and non-empty bytes:

```bash
# Against a production storefront server (rejects /catalogue-media/* dev paths):
STOREFRONT_TEST_URL=http://127.0.0.1:3000 STOREFRONT_TEST_MODE=production pnpm test:photos

# Against a development storefront server:
STOREFRONT_TEST_URL=http://127.0.0.1:3000 STOREFRONT_TEST_MODE=development pnpm test:photos
```

---

## 4. Playwright Browser, Responsive, Accessibility & Fail-Closed Suite (`pnpm test:e2e`)

Configured in [`playwright.config.ts`](../../playwright.config.ts). Each run creates an isolated temporary `JERSEYTZ_DEV_DATA_DIR` via `globalSetup` and cleans it up in `globalTeardown`, so developer `.dev-data/` is never mutated.

When production builds exist (`pnpm build`), Playwright starts **four isolated servers** (`:3100` dev storefront, `:3101` dev admin preview, `:3102` prod storefront, `:3103` prod admin) and runs **4 projects (`11` tests)**:

- **`storefront-dev-integration`:**
  - Homepage, navigation, `/shop` catalogue, `/search`, `/faq -> /help` redirect, `/size-guide`, and `/login`.
  - Full PDP -> size validation alert -> size `M` + custom `MESSI 10` personalization -> wishlist save -> `/bag` quantity increment -> `/checkout` Tanzania Region/District/Ward combobox flow.
  - Responsive horizontal-overflow assertions across `375px`, `390px`, `768px`, `1024px`, and `1440px`.
  - Cross-application synchronization (`tests/e2e/integration/dev-sync.spec.ts`): creates an announcement and updates stock in Admin API (`:3101`) and asserts immediate reflection on Storefront (`:3100`).
- **`admin-dev-preview`:**
  - Overview, Products, Inventory, Orders, Customers, Payments, Storefront CMS, Analytics, Settings, and Staff directory smoke & WCAG AA `@axe-core/playwright` scans.
  - Granular RBAC enforcement verifying `staff-support` sees restricted UI on `/admin/settings/security` and receives `HTTP 403` on direct `POST` to `/admin-api/discounts` and `/admin-api/storefront`.
  - Responsive layout verification across `375px`, `768px`, `1024px`, and `1440px`.
- **`storefront-prod-smoke`:** Runs `@prod-smoke` journeys against the compiled production storefront (`:3102`).
- **`prod-fail-closed`:** Verifies HTTP security headers (`CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, no `X-Powered-By`) and confirms `/dev/*`, `/api/dev-account`, `/api/checkout/simulate`, `/admin/**`, and `/admin-api/**` return `HTTP 404` in production builds.

To regenerate visual verification screenshots in `docs/implementation/screenshots/`:

```bash
CAPTURE_E2E_SCREENSHOTS=1 pnpm test:e2e
```
