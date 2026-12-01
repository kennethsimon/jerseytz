# 08 — Performance, Scalability, Accessibility & SEO Audit

> [!NOTE]
> **Measurement Honesty Note:** No Lighthouse scores, Core Web Vitals (`LCP`, `INP`, `CLS`), or headless browser DevTools network waterfalls are fabricated in this report because Chrome DevTools MCP was unavailable. All findings below derive from static bundle/rendering inspection, CSS media-query review, JSX accessibility semantics, and executed `tsc` / Node test timings.

---

## 1. Next.js Rendering Modes & Server Performance

### 1.1 Storefront Rendering Characteristics
- **Root Layout (`app/layout.tsx`):** Calls `readStoreCatalogue()` and `readPublicStorefrontCms()`.
  - In `NODE_ENV=development`, both call `await connection()`, making every storefront route dynamically rendered so local CMS/catalogue edits reflect immediately.
  - In `NODE_ENV=production`, both currently short-circuit to `undefined`, allowing static generation of `/products/[slug]` via `generateStaticParams()`.
- **Target Production Caching Strategy (with NestJS Backend):**
  - Do **not** force `await connection()` on `app/layout.tsx` in production! Instead, fetch published navigation/announcements/SEO shell via `fetch(API_URL + '/api/v1/storefront/shell', { next: { revalidate: 60, tags: ['cms-shell'] } })` and trigger Next.js `revalidateTag('cms-shell' | 'catalogue')` via a signed webhook from NestJS whenever an admin publishes CMS or product updates. This preserves sub-100ms CDN edge caching for Dar es Salaam mobile shoppers on 3G/4G networks.

### 1.2 Backend I/O & Algorithmic Bottlenecks in Current Local Mode
1. **Full-Dataset In-Memory Reads on Every Admin Request:** `/admin/analytics/*` (`loadAnalyticsDataset` in `admin/lib/analytics/server.ts`) reads and `JSON.parse`s `8` entire JSON files (`catalogue`, `inventory`, `orders`, `customers`, `payments`, `delivery`, `discounts`, `marketing`) on every tab navigation and runs `O(Orders × Items)` aggregation in Node.js memory. Fine for `< 1,000` dev orders (`~15ms` in tests), **unacceptable at `50,000+` orders**.
   - **Production Fix:** Replace with indexed PostgreSQL date-bucket SQL queries (`DATE_TRUNC('day', created_at AT TIME ZONE 'Africa/Dar_es_Salaam')`) and hourly materialized rollups for dashboard KPIs.
2. **Large Client Component Files in Admin (`1,023–1,856` LOC):**
   - Zero heavy chart libraries are installed (`package.json` has **only** `next`, `react`, `react-dom`, `lucide-react` — all charts in `admin/components/analytics` are lightweight, zero-dependency custom SVG components!). This keeps `node_modules` remarkably lean, though splitting `SpecialtyAndReportsWorkspaces.tsx` (`1,856`L) and `StaffRolesActivityViews.tsx` (`1,841`L) via `next/dynamic` or per-route client modules will reduce per-page hydration work.

---

## 2. Font, Media & Asset Optimization

- **Fonts (Strong):** Both `/` and `/admin` self-host variable `woff2` fonts (`inter.woff2`, `inter-tight.woff2`) via `next/font/local` with `display: 'swap'`, eliminating render-blocking Google Fonts DNS/TLS round-trips.
- **Storefront Images (`components/ui/Photo.tsx`):** Uses `next/image` with bundled `.webp` imports in static mode (`sizes` attributes set for grid cards and hero banners) and safe fallback placeholders when reference art is absent.
- **Uploaded Media Caveat:** Dynamic uploads served through `/catalogue-media/[key]` or `/admin-api/catalogue/media/[key]` bypass CDN edge resizing until migrated to Cloudflare R2 + `next.config.ts` `images.remotePatterns`.
- **Test Regression Found (`scripts/check-published-photos.mjs`):** Running `node scripts/check-published-photos.mjs` against `next dev` (`:3000`) failed (`Missing bundled clubs photo in the rendered homepage`) because `next dev` activates `readPublicStorefrontCms()`, which renders CMS image string URLs (`/images/collections/clubs.webp`) rather than static ES-module import URLs (`/_next/static/media/clubs.<hash>.webp`). Update the test script to run against a `next build && next start` server (as its test title states) or accept both `/_next/image?url=%2Fimages%2Fcollections%2F...` and `/_next/static/media/...`.

---

## 3. Responsive CSS Breakpoint Audit

CSS media queries across `globals.css`, `shop.css`, `shopping.css`, `admin.css`, `catalogue.css`, `orders.css`, `analytics.css`, and `settings.css` cover mobile-first and desktop breakpoints (`375px`, `640px`, `768px`, `960px`, `1024px`, `1280px`, `1440px+`):
- **Storefront (`375px`–`430px` Mobile):** Mobile drawer navigation, sticky bottom `Add to Bag` bar (`PurchasePanel.tsx:194` via `IntersectionObserver`), stacked single-column checkout, and scrollable filter chips are implemented.
- **Admin (`768px`–`1280px` Tablet/Laptop):** `<AdminShell>` collapses the sidebar into a slide-over drawer below `1024px` (`mobileOpen` state + backdrop) and wraps wide data tables in `overflow-x: auto` containers. As noted in `03-ui-ux-audit.md`, the 3-pane `/admin/storefront/homepage` editor benefits from auto-collapsing the main sidebar below `1440px`.

---

## 4. Accessibility Audit (WCAG 2.2 AA — Code-Level Inspection)

| Criterion | Status | Code Evidence | Remediation Needed |
| --- | --- | --- | --- |
| Landmarks & Skip Links | **Pass** | `StorefrontShell.tsx` and `AdminShell.tsx` provide skip-to-main links, `<header>`, `<nav>`, `<main id="...">`, `<footer>` | None |
| Form Labels & Error Announcements | **Pass** | `AuthScreen.tsx:121` focuses first `[aria-invalid="true"]` input on submit; `PurchasePanel.tsx:129` uses `role="alert"` + `aria-describedby` | Maintain pattern on new Admin Login/MFA forms |
| Native `<dialog>` Modals | **Pass** | Size guide (`PurchasePanel.tsx:199`) and admin confirmation modals use native `<dialog>.showModal()` (built-in Escape & focus trap) | Ensure focus returns cleanly on custom non-`<dialog>` drawers |
| Live Status Updates | **Pass** | PDP total price uses `aria-live="polite"`; loading states use `role="status"` | None |
| Accessible Data Visualizations | **Strong** | Custom SVG charts in `admin/components/analytics` pair `role="img" aria-label="..."` with expandable `<details>` tabular data fallbacks for screen readers | Keep `<details>` table parity if adding new charts |
| Colour Contrast | **Pass** | `#111111` on `#FFFFFF` (`18.8:1`), `#5C5F62` on `#FFFFFF` (`6.4:1`), `#FFFFFF` on `#C8102E` (`6.5:1`) all exceed WCAG AA `4.5:1` | Audit muted badge combinations during Playwright `@axe-core` suite |
| Reduced Motion | **Partial** | `globals.css` & `auth.css` respect `@media (prefers-reduced-motion: reduce)` for spinners/transitions; verify admin CSS animations (`analytics.css`) also disable transitions | Add global `@media (prefers-reduced-motion: reduce)` reset to `admin/app/admin.css` |

---

## 5. SEO & Discoverability Audit

1. **Dynamic Metadata (`generateMetadata`):** Implemented on `app/layout.tsx`, `app/products/[slug]/page.tsx`, `app/shop/[[...segments]]/page.tsx`, and `app/(support)/[page]/page.tsx`, honouring per-entity `SeoOverride` (`seoTitle`, `seoDescription`, `ogImage`, `noIndex`) from the Storefront CMS.
2. **Structured Data (`JSON-LD`):** `app/products/[slug]/page.tsx` emits schema.org `Product` + `Offer` (`priceCurrency: 'TZS'`, `availability` mapped to `InStock` / `OutOfStock`). *(Fix `<` escaping as noted in `SEC-08`.)*
3. **Robots Directive Hygiene:** Transactional/private routes (`/bag`, `/search`, `/checkout`, `/account`, `/admin`) set `robots: { index: false }` and are disallowed in `app/robots.ts`.
4. **Two SEO Defects to Fix Before Launch (P1):**
   - [app/sitemap.ts](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/app/sitemap.ts) imports static `products` from `lib/catalogue.ts` instead of published database products/collections/CMS pages, and returns `[]` if `NEXT_PUBLIC_SITE_URL` is unset.
   - Missing `NEXT_PUBLIC_SITE_URL` in environment defaults causes `metadataBase` to be omitted during builds unless CMS `canonicalOrigin` is populated.
