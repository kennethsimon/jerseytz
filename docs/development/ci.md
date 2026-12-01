# Continuous Integration & Recommended Branch Protection

## 1. GitHub Actions Workflow (`.github/workflows/ci.yml`)

The repository CI pipeline ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)) triggers on every `pull_request` and every `push` to `main`.

### Security & Reliability Design

- **Least-privilege permissions:** `permissions: { contents: read }` at workflow level.
- **No external secrets or live credentials required:** Uses synthetic seed data and isolated temporary directories (`JERSEYTZ_DEV_DATA_DIR`), never requiring live payment gateways or production databases.
- **Zero `continue-on-error`:** Every quality gate is blocking.
- **Preview flag isolation:** Production build steps explicitly `unset JERSEYTZ_ADMIN_PREVIEW JERSEYTZ_SIMULATE_PAYMENTS` before running `pnpm build:storefront` and `pnpm build:admin`.

### Pipeline Jobs

1. **`Boundaries, Lint, Typecheck, Unit Tests & Audit` (`quality-and-unit`):**
   - Checkout (`actions/checkout@v4`)
   - Pinned `pnpm` (`pnpm/action-setup@v4`, reads `packageManager` from `package.json`)
   - Node.js `22` LTS (`actions/setup-node@v4` reading `.nvmrc`, with `pnpm` store cache)
   - `pnpm install --frozen-lockfile`
   - `pnpm check:boundaries`
   - `pnpm lint`
   - `pnpm format:check`
   - `pnpm typecheck`
   - `pnpm test` (`56` unit, domain, and RBAC tests)
   - `pnpm audit --audit-level=high`
2. **`Production Builds, Photo Verification & Playwright E2E` (`build-and-e2e`, depends on `quality-and-unit`):**
   - `pnpm build:storefront` & `pnpm build:admin` in `NODE_ENV=production`
   - `STOREFRONT_TEST_MODE=production pnpm test:photos` against live `next start`
   - `pnpm exec playwright install --with-deps chromium`
   - `pnpm test:e2e` (all 4 Playwright projects across dev & prod servers)
   - Uploads `playwright-report/`, `test-results/` (failure screenshots & traces), and server logs as `playwright-e2e-diagnostics` (`retention-days: 14`) when a failure occurs.

---

## 2. Recommended GitHub Branch Protection Rules for `main`

_(Repository settings were intentionally not modified automatically during Phase 12.0. Apply the following rules in GitHub **Settings → Branches → Branch protection rules** for `main` after reviewing this branch:)_

1. **Require a pull request before merging:**
   - Require at least `1` approval.
   - Dismiss stale pull request approvals when new commits are pushed.
2. **Require status checks to pass before merging:**
   - Require branches to be up to date before merging.
   - Required checks:
     - `Boundaries, Lint, Typecheck, Unit Tests & Audit`
     - `Production Builds, Photo Verification & Playwright E2E`
3. **Require conversation resolution before merging:** Enabled.
4. **Do not allow bypassing the above settings / Block force pushes & deletions:** Enabled.
