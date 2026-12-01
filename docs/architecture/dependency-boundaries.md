# Dependency Boundaries & Static Enforcement

## 1. Allowed Workspace Dependency Graph

JerseyTZ enforces a strict directed acyclic graph (DAG) across `apps/*` and `packages/*`:

| Source Workspace            | Allowed `@jerseytz/*` Dependencies                                                                         | Forbidden Imports                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `@jerseytz/contracts`       | _(none)_                                                                                                   | `@jerseytz/*`, `next`, `react`, `node:fs`, `@nestjs/*`, `@prisma/*`                                 |
| `@jerseytz/domain`          | `@jerseytz/contracts`                                                                                      | `@jerseytz/config`, `@jerseytz/dev-persistence`, `apps/*`, `next`, `react`, `node:fs`               |
| `@jerseytz/config`          | `@jerseytz/contracts` _(optional)_                                                                         | `@jerseytz/domain`, `@jerseytz/dev-persistence`, `apps/*`, `next`, `react`                          |
| `@jerseytz/dev-persistence` | `@jerseytz/contracts`, `@jerseytz/domain`, `@jerseytz/config`                                              | `apps/*`, `next`, `react`                                                                           |
| `@jerseytz/storefront`      | `@jerseytz/contracts`, `@jerseytz/domain`, `@jerseytz/config`, `@jerseytz/dev-persistence` _(server-only)_ | `@jerseytz/admin`, `apps/admin/**`, `@jerseytz/dev-persistence/*` in `'use client'` files           |
| `@jerseytz/admin`           | `@jerseytz/contracts`, `@jerseytz/domain`, `@jerseytz/config`, `@jerseytz/dev-persistence` _(server-only)_ | `@jerseytz/storefront`, `apps/storefront/**`, `@jerseytz/dev-persistence/*` in `'use client'` files |

## 2. Three-Layer Enforcement

Boundaries are enforced automatically at three independent layers so violations fail immediately in local development and CI:

### Layer 1: `scripts/check-boundaries.mjs` (`pnpm check:boundaries`)

Scans every `.ts`, `.tsx`, `.mts`, `.mjs`, `.js`, and `.jsx` source file across `apps/` and `packages/` plus every `package.json` manifest to verify:

1. Zero relative or package imports from `apps/storefront` into `apps/admin` or vice versa.
2. Zero imports of `@jerseytz/dev-persistence` inside `'use client'` components (preventing `node:fs` or private persistence models from entering browser bundles).
3. Zero framework or filesystem imports inside `@jerseytz/contracts` and `@jerseytz/domain`.
4. Zero undeclared or circular `@jerseytz/*` dependencies in `package.json` manifests.
5. Zero `as unknown` unsafe payload casts in application or package source files.

### Layer 2: ESLint 9 `no-restricted-imports` (`eslint.config.mjs`)

Provides real-time IDE feedback and `pnpm lint` enforcement blocking cross-application paths (`**/apps/admin/**`, `**/apps/storefront/**`, `@jerseytz/admin`, `@jerseytz/storefront`).

### Layer 3: Next.js `'server-only'` Guard

The root entrypoint of `@jerseytz/dev-persistence` (`packages/dev-persistence/src/index.ts`) imports `'server-only'`, causing Next.js/Turbopack compilation to fail immediately if any Client Component attempts to import `@jerseytz/dev-persistence`.

## 3. Public vs Private Data Boundary

- **Public Storefront Projections:** `publishedCatalogue()` (`@jerseytz/dev-persistence`), `readPublicStorefrontCms()` (`apps/storefront/lib/local-cms.ts`), and `toPublicStoreConfiguration()` strip `costPrice`, supplier metadata, draft homepage/page revisions, newsletter subscriber PII, staff identities, internal customer/order/ticket notes (`sanitizeTicketForCustomer`), and security policies before data reaches any storefront component.
- **Administrative API Boundary:** Every `/admin-api/*` route handler in `@jerseytz/admin` enforces `isSameOriginRequest(request)` on mutations and `authorizeStaffApi(requiredPermissions, { locationIds })` (`apps/admin/lib/api-guard.ts`) before executing domain mutations.
