# Continuous Integration & Recommended Branch Protection

## 1. GitHub Actions Workflow (`.github/workflows/ci.yml`)

The repository CI pipeline ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)) triggers on every `pull_request` and every `push` to `main`.

### Security & Reliability Design

- **Least-privilege permissions:** `permissions: { contents: read }` at workflow level.
- **No external secrets or live credentials required:** Uses GitHub Actions service containers (`postgres:16.8-alpine` and `redis:7.4-alpine` bound to `127.0.0.1`), synthetic seed data, and isolated temporary directories (`JERSEYTZ_DEV_DATA_DIR`).
- **Zero `continue-on-error`:** Every quality gate is blocking.
- **Preview flag isolation:** Production build steps explicitly `unset JERSEYTZ_ADMIN_PREVIEW JERSEYTZ_SIMULATE_PAYMENTS` before running `pnpm build:storefront` and `pnpm build:admin`.

### Pipeline Jobs

1. **`Boundaries, Lint, Typecheck, Unit Tests & Audit` (`quality-and-unit`):**
   - Checkout (`actions/checkout@v4`), pinned `pnpm@12.23.0` (`pnpm/action-setup@v4`), and Node.js `22` LTS (`actions/setup-node@v4` reading `.nvmrc`)
   - `pnpm install --frozen-lockfile` + `pnpm build:packages`
   - `pnpm db:validate` & `pnpm db:generate`
   - `pnpm check:boundaries`
   - `pnpm lint`
   - `pnpm format:check`
   - `pnpm typecheck`
   - `pnpm test` (`68` unit, contract, API client, API unit, storefront, and admin domain/RBAC tests)
   - `pnpm audit --audit-level=high`
2. **`Backend PostgreSQL, Redis, OpenAPI Drift & Docker Build` (`backend-integration-and-contracts`, depends on `quality-and-unit`):**
   - Runs real `postgres:16.8-alpine` (`TZ=UTC`) and `redis:7.4-alpine` service containers with healthchecks
   - `pnpm build:api`
   - `pnpm api:client:check` (fails if `apps/api/openapi.json` or `packages/api-client/src/generated/openapi.d.ts` drifts from NestJS controllers)
   - `pnpm test:api:integration` (`9` real PostgreSQL 16 + Prisma migration/transaction and real Redis + BullMQ tests)
   - `pnpm test:api:e2e` (`6` HTTP E2E, security header, CORS, rate-limit `429`, readiness `503`, and live `@jerseytz/api-client` tests)
   - `docker build -f apps/api/Dockerfile -t jerseytz-api:ci .` (verifies multi-stage non-root production image build)
3. **`Frontend Production Builds, Photo Verification & Playwright E2E` (`build-and-e2e`, depends on `quality-and-unit`):**
   - `pnpm build:storefront` & `pnpm build:admin` in `NODE_ENV=production`
   - `STOREFRONT_TEST_MODE=production pnpm test:photos` against live `next start`
   - `pnpm exec playwright install --with-deps chromium`
   - `pnpm test:e2e` (all 4 Playwright projects across dev & prod servers)
   - Uploads `playwright-report/`, `test-results/`, and server logs as `playwright-e2e-diagnostics` (`retention-days: 14`) when a failure occurs.

---

## 2. Recommended GitHub Branch Protection Rules for `main`

_(Repository settings are intentionally not modified automatically. Apply the following rules in GitHub **Settings → Branches → Branch protection rules** for `main`:)_

1. **Require a pull request before merging:**
   - Require at least `1` approval.
   - Dismiss stale pull request approvals when new commits are pushed.
2. **Require status checks to pass before merging:**
   - Require branches to be up to date before merging.
   - Required checks:
     - `Boundaries, Lint, Typecheck, Unit Tests & Audit`
     - `Backend PostgreSQL, Redis, OpenAPI Drift & Docker Build`
     - `Frontend Production Builds, Photo Verification & Playwright E2E`
3. **Require conversation resolution before merging:** Enabled.
4. **Do not allow bypassing the above settings / Block force pushes & deletions:** Enabled.
