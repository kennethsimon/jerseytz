# 05 — Technical Architecture & Code Quality Audit

---

## 1. Repository Topology & Dual-App Coupling

JerseyTZ currently operates as **two standalone Next.js App Router applications inside a single Git repository without a workspace manager (`pnpm`/`npm` workspaces)**:

| Attribute | Storefront (`/`) | Administrative Platform (`/admin`) | Architectural Implication |
| --- | --- | --- | --- |
| Package Name | `jerseytz` | `jerseytz-admin` | Independent `node_modules` installations |
| `next` Version | `^16.0.0` | `16.4.6` (pinned) | Minor version drift across root and `admin/` |
| `react` / `react-dom` | `^19.2.0` | `19.3.1` (pinned) | Minor React version skew when root imports `../admin/lib/*` |
| `typescript` | `^5.9.0` | `5.9.3` | Both pass `tsc --noEmit` with `0` errors |
| `package-lock.json` | **Missing (`ENOLOCK`)** | Present (`0` npm audit vulns) | **P1:** Non-deterministic storefront installs in CI/CD |
| `next.config.*` | **None** (uses Next defaults) | `admin/next.config.ts` (`poweredByHeader: false`) | Root lacks `poweredByHeader: false`, redirects, and CDN `images.remotePatterns` |
| ESLint / Linter | **None** | **None** | **P2:** No automated lint rules (`react-hooks`, import boundaries) |

### 1.1 Cross-Boundary Source Imports (Critical Coupling)
The root storefront imports TypeScript source files directly out of `../admin/lib/*` in six places:
- [lib/local-catalogue.ts](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/lib/local-catalogue.ts) -> `../admin/lib/catalogue/{repository,public}`, `../admin/lib/inventory/repository`, `../admin/lib/settings/repository`
- [lib/local-cms.ts](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/lib/local-cms.ts) -> `../admin/lib/{storefront,marketing,orders,settings}/*`
- [lib/checkout/local-config.ts](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/lib/checkout/local-config.ts) -> `../admin/lib/{delivery,payments,settings}/*`
- [components/home/Storefront.tsx](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/components/home/Storefront.tsx) -> `../admin/lib/storefront/model` *(bundled into storefront client JS!)*
- [app/api/checkout/simulate/route.ts](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/app/api/checkout/simulate/route.ts), [app/api/discounts/evaluate/route.ts](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/app/api/discounts/evaluate/route.ts), [app/api/newsletter/subscribe/route.ts](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/app/api/newsletter/subscribe/route.ts), [app/api/dev-account/route.ts](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/app/api/dev-account/route.ts)

**Why this matters:**
1. Deploying `/` to Vercel as an isolated root project without `/admin` would break compilation unless shared types/models live in a workspace package (`packages/contracts`) and runtime reads go over HTTP to NestJS (`/api/v1/*`).
2. Importing `defaultHomepageSections` from `admin/lib/storefront/model` inside `'use client'` `Storefront.tsx` pulls admin CMS schema helpers into the customer browser bundle.

---

## 2. Server vs Client Component Boundaries

| Workspace | Total `.tsx` Files | Server Components | `'use client'` Components | Client Ratio | Assessment |
| --- | :---: | :---: | :---: | :---: | --- |
| Storefront (`app/` + `components/`) | `78` | `42` | `36` | `46.2%` | Appropriate for interactive bag, filters, gallery, checkout, and personalization |
| Admin (`admin/app/` + `admin/components/`) | `177` | `128` | `49` | `27.7%` | Clean pattern: `100%` of route `page.tsx` files are async Server Components feeding typed initial props into interactive workspace clients |

- `import 'server-only'` is properly placed on sensitive modules (`admin/lib/access.ts`, `lib/local-cms.ts`, `lib/auth/service.ts`, `lib/account/service.ts`, `lib/support/contact-service.ts`).

---

## 3. Codebase Size, Modularity & Technical Debt

Total TypeScript/TSX across `components + lib + admin/components + admin/lib`: **`46,306` lines**.

### 3.1 Large Monolithic Client View Files (P2 Maintainability Debt)
While domain logic in `admin/lib/*` is cleanly decomposed (`model.ts`, `operations.ts`, `repository.ts`, `server.ts`), several administrative React client files combine multiple sub-screens into single `1,000+` line files:
- `admin/components/analytics/SpecialtyAndReportsWorkspaces.tsx` — **`1,856` lines**
- `admin/components/settings/StaffRolesActivityViews.tsx` — **`1,841` lines**
- `admin/components/settings/OperationalWorkspaces.tsx` — **`1,195` lines**
- `admin/components/storefront/HomepageEditor.tsx` — **`1,039` lines**
- `admin/components/settings/BusinessAndCommerceSettingsViews.tsx` — **`1,023` lines**

**Recommendation:** Do not rewrite these before backend integration (their prop contracts are stable), but split each by tab/sub-route when wiring `fetch` mutations to NestJS endpoints so React Fast Refresh and code-splitting stay fast.

### 3.2 TypeScript Strictness & Runtime Boundary Validation
- **Strengths:** `strict: true` enabled in both `tsconfig.json` files; **`0` occurrences** of `: any` or `as any` across the entire repository.
- **Boundary Gap (P1 for Backend):** `11` occurrences of `body.payload as unknown as Parameters<typeof ...>[1]` exist in `admin/app/admin-api/{storefront,discounts,marketing}/route.ts`. Although the underlying domain functions in `operations.ts` perform runtime string/number checks, NestJS controllers must validate every request payload upfront using `Zod` or `class-validator` (`ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`).

---

## 4. Recommended Target Workspace Architecture

Convert the repository into a **`pnpm` workspace monorepo** during Phase 12.1 without altering approved UI components:

```text
jerseytz/
├── pnpm-workspace.yaml
├── apps/
│   ├── storefront/          # Existing root Next.js storefront (decoupled from admin/)
│   ├── admin/               # Existing admin Next.js app (switched from JSON repos to API client)
│   └── api/                 # New NestJS + Prisma + BullMQ production backend
└── packages/
    └── contracts/           # Shared TypeScript DTOs, Zod schemas, TZS formatters, TZ phone/location utils, RBAC permission enums
```

**Why Monorepo Over Separate Repositories:**
- Eliminates version drift (`next`, `react`, `typescript`) and missing lockfile bugs via a single `pnpm-lock.yaml`.
- Allows `storefront`, `admin`, and `api` to share exact TypeScript DTOs, `GranularPermission` constants, and Tanzania phone/region validators in `packages/contracts` with zero cross-app relative import hacks.
