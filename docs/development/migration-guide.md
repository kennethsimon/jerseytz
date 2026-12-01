# Monorepo Migration Guide (Phase 12.0)

This guide explains what changed when JerseyTZ migrated from a root-storefront + nested-`admin/` layout to the `pnpm` workspace monorepo in Phase 12.0, and how to migrate any uncommitted local development state safely.

---

## 1. Directory Mapping

| Pre-Phase 12.0 Path                                       | Phase 12.0 Monorepo Path                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `./app`, `./components`, `./lib`, `./public`, `./scripts` | `apps/storefront/{app,components,lib,public,scripts}` (`@jerseytz/storefront`) |
| `./admin/{app,components,lib,public,scripts}`             | `apps/admin/{app,components,lib,public,scripts}` (`@jerseytz/admin`)           |
| `admin/lib/*/model.ts` (shared DTOs & enums)              | `packages/contracts/src/*` (`@jerseytz/contracts`)                             |
| Pure TZS, Tanzania geography, print & order helpers       | `packages/domain/src/*` (`@jerseytz/domain`)                                   |
| Env & security header helpers                             | `packages/config/src/*` (`@jerseytz/config`)                                   |
| `admin/lib/*/{repository,operations}.ts`                  | `packages/dev-persistence/src/*` (`@jerseytz/dev-persistence`)                 |
| `admin/.catalogue/*.json` (local dev runtime data)        | `<repo-root>/.dev-data/*.json` (gitignored)                                    |

---

## 2. Migrating Existing Local Development Data (`admin/.catalogue` → `.dev-data`)

If your local machine has existing development JSON files or uploaded preview media under `admin/.catalogue/` or `apps/admin/.catalogue/`:

1. Preview what will be copied (dry run — modifies nothing):

```bash
node scripts/migrate-dev-data.mjs
```

2. Copy files non-destructively into `<repo-root>/.dev-data/`:

```bash
node scripts/migrate-dev-data.mjs --apply
```

- Existing files already present in `.dev-data/` are **never overwritten** unless `--overwrite` is explicitly passed.
- Original files in the legacy directory are left untouched as a backup until you choose to delete them.
- `resolveDevDataDirectory()` (`@jerseytz/config`) also honors `JERSEYTZ_DEV_DATA_DIR` (canonical) and `JERSEYTZ_CATALOGUE_DIR` (legacy alias), and automatically falls back to `apps/admin/.catalogue` if `.dev-data` does not exist yet.

---

## 3. Package Manager Transition (`npm` → `pnpm`)

1. Remove any stale nested `node_modules` if switching from an older branch:

```bash
rm -rf node_modules admin/node_modules
```

2. Use `pnpm` from the repository root (`npm` and `admin/package-lock.json` are retired):

```bash
pnpm install
pnpm dev
```

---

## 4. Import Rules for Contributors

- **Never** import across `apps/storefront` and `apps/admin` (`pnpm check:boundaries` and ESLint will fail the build).
- Put shared DTOs, enums, and boundary validators in `@jerseytz/contracts`.
- Put pure, side-effect-free calculations in `@jerseytz/domain`.
- Keep `@jerseytz/dev-persistence` strictly inside Server Components, Route Handlers, and server actions (`'server-only'`).
