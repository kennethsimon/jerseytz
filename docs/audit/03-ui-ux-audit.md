# 03 — UI, UX & Design System Audit

> [!NOTE]
> **Verification Method & Honesty Boundary:** Chrome DevTools / headless browser screenshot automation was unavailable in this audit environment (`browser` subagent / MCP unavailable; earlier user-uploaded screenshots from Phases 11.7 and 11.8 were reviewed). All evaluations below are grounded in **direct inspection of CSS tokens, layout rules, responsive media queries, JSX semantics, and user-uploaded screenshots**. Scores below measure **UI/UX Design & Interaction Quality** (`0–10`) independently of backend production readiness.

---

## 1. Storefront Design System Assessment (`app/*.css`)

### 1.1 Aesthetic Alignment
The storefront (`globals.css`, `shop.css`, `shopping.css`, `support.css`, `search.css`, `auth.css`, `account.css`, `orders.css`) achieves a restrained, editorial football-retail aesthetic aligned with **Nike, Adidas, Classic Football Shirts, and END.**:
- **Typography:** Self-hosted `Inter` (`--font-inter`) and `Inter Tight` (`--font-inter-tight`) variable `woff2` fonts via `next/font/local` (`display: 'swap'`), paired with strong condensed/editorial display hierarchy, tight negative tracking on hero headlines, and tabular numerals (`font-variant-numeric: tabular-nums`) on TZS pricing.
- **Colour Discipline:** High-contrast `#FFFFFF` / `#F7F7F5` surfaces, deep `#111111` ink, muted neutral borders (`#E5E5E2`), and selective JerseyTZ crimson/red brand accents (`#C8102E` / `--brand-red`) reserved for primary CTAs, active indicators, and sale badges. Zero decorative gradients, glassmorphism, or neon SaaS chrome.
- **Iconography:** Consistent `lucide-react` (`0.468.0`) stroke weights (`1.6`–`1.8`) with `aria-hidden="true"` on decorative icons.

### 1.2 Storefront UX Friction & Pre-Launch Copy Defects
1. **Visible Developer/Sample Disclaimers on Live Storefront Templates (P1):**
   - [PurchasePanel.tsx](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/components/products/PurchasePanel.tsx#L106) displays `"Product preview · Sample prices and sizes · Stock unverified"` directly beneath the jersey price, and line `170` displays `"Sample printing fee per jersey. Printing is part of the bag preview."`
   - [app/products/[slug]/page.tsx](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/app/products/[slug]/page.tsx#L139) accordion copy states `"Return terms are pending"` and `"adds a sample fee of ..."`, even though `/delivery-returns` and admin personalization settings already exist.
   - [AuthScreen.tsx](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/components/auth/AuthScreen.tsx#L156-L175) displays `"Customer accounts are in development"` and `"I understand the Terms and Privacy Policy are pending."`
2. **Text-Only Club Crests:** Because licensed club crests are pending clearance (`lib/team-artwork.ts`), club navigation and featured team cards render typographic monograms rather than vector crests. While legally responsible, licensed crests or clean kit silhouettes will improve visual scannability at launch.

---

## 2. Administrative Design System Assessment (`admin/app/*.css`)

### 2.1 Aesthetic Alignment
The admin workspace (`admin.css`, `catalogue.css`, `inventory.css`, `orders.css`, `analytics.css`, `settings.css`) delivers a calm, dense operational workspace inspired by **Shopify Admin, Stripe Dashboard, Linear, and Vercel**:
- **Token Consistency:** Unified around `--admin-bg` (`#F6F6F7`), `--admin-white` (`#FFFFFF`), `--admin-ink` (`#111213`), `--admin-muted` (`#5C5F62`), `--admin-line` (`#E1E3E5`), and `--admin-red` (`#C8102E`). (An earlier Phase 11.8 token mismatch in `analytics.css` where undefined `--surface` rendered grey panels was diagnosed from user screenshot evidence and resolved in commit `3543bfd`.)
- **Information Density & Chrome:** Collapsible grouped left sidebar (`WORKSPACE`, `CATALOGUE`, `OPERATIONS`, `MARKETING`, `INSIGHTS`, `SYSTEM`), sticky top bar with `⌘K` search trigger, operational notification bell with unread count, `View store ↗` link, and development role switcher (`DEV ROLE PREVIEW`).
- **Destructive Action & Dirty-Form Safety:** Role deletion, staff deactivation, maintenance mode activation, and order cancellation require explicit confirmation dialogs or typed confirmation phrases.

### 2.2 Admin UI/Component Architecture Debt
1. **CSS Stylesheet Proliferation & Selector Overlap Risk (P2):** `admin/app/layout.tsx` imports six global stylesheets (`admin.css`, `catalogue.css`, `inventory.css`, `orders.css`, `analytics.css`, `settings.css`) simultaneously into every route. While class prefixes (`admin-`, `cat-`, `inv-`, `ord-`, `an-`, `set-`) prevent most collisions, shared utility classes (`.badge`, `.btn`, table paddings) are redefined across multiple files.
2. **Homepage Visual Editor Canvas Density on Smaller Laptops (`1280px`–`1366px`) (P2):** As seen in the Phase 11.7 user screenshot (`media_1796029834798_59a857bb.jpg`), the 3-pane Homepage Visual Editor (left section tree + centre live preview canvas + right inspector) is tight when the main admin sidebar is expanded on `1280px` viewports; auto-collapsing the main admin sidebar on entering `/admin/storefront/homepage` will improve breathing room.
3. **Duplicated Primitive Patterns Across Storefront & Admin (P3):** Badge pills, modal `<dialog>` wrappers, empty states, and TZS currency formatters (`formatPrice` / `formatTzs`) are implemented separately in `/` and `/admin`. Keep Storefront and Admin visual primitives separate (their design goals differ: editorial retail vs high-density back-office), but share formatting/validation contracts via a shared package.

---

## 3. Screen-by-Screen UI/UX Quality Evaluation (`0–10`)

*Visual verification column marks `Screenshot + Code` where user-uploaded screenshots confirmed live browser rendering, and `Code-audited` where assessed via JSX/CSS inspection.*

| Screen / Workspace Group | Verification Basis | Visual Hierarchy | Typography | Spacing & Alignment | Component Consistency | Copy Clarity | Responsive CSS | Empty / Loading / Error States | Overall UX Score |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Storefront Homepage (`/`) | Code-audited | 9.5 | 9.5 | 9.0 | 9.0 | 9.0 | 9.0 | 8.5 | **9.1 / 10** |
| Catalogue, Collections & Search (`/shop/*`, `/search`) | Code-audited | 9.0 | 9.0 | 9.0 | 9.0 | 9.0 | 9.0 | 9.0 | **9.0 / 10** |
| Product Detail & Personalization (`/products/[slug]`) | Code-audited | 9.0 | 9.0 | 9.0 | 9.0 | 6.5 *(sample copy)* | 9.0 | 8.5 | **8.6 / 10** |
| Bag & Checkout Flow (`/bag`, `/checkout`, `/checkout/payment`) | Code-audited | 9.0 | 9.0 | 9.0 | 9.0 | 9.0 | 9.0 | 9.0 | **9.0 / 10** |
| Post-Checkout & Order Tracking (`/order-confirmation/*`, `/track-order/*`) | Code-audited | 8.5 | 9.0 | 8.5 | 9.0 | 8.5 | 8.5 | 9.0 | **8.7 / 10** |
| Customer Auth & Account (`/login`, `/register`, `/dev/account/*`) | Code-audited | 9.0 | 9.0 | 9.0 | 9.0 | 7.0 *(pending copy)* | 9.0 | 9.0 | **8.7 / 10** |
| Support & Editorial Pages (`/[page]`) | Code-audited | 8.5 | 9.0 | 9.0 | 8.5 | 9.0 | 9.0 | 8.5 | **8.8 / 10** |
| Admin Overview Dashboard (`/admin`) | Code-audited | 9.0 | 9.0 | 9.0 | 9.0 | 9.0 | 8.5 | 9.0 | **8.9 / 10** |
| Admin Catalogue (`products`, `collections`, `teams`, `leagues`, `brands`) | Code-audited | 9.0 | 9.0 | 8.5 | 9.0 | 9.0 | 8.5 | 9.0 | **8.9 / 10** |
| Admin Inventory, Stock Counts & Locations (`/admin/inventory/*`) | Code-audited | 9.0 | 9.0 | 9.0 | 9.0 | 9.0 | 8.5 | 9.0 | **8.9 / 10** |
| Admin Orders, Fulfillment, Personalization & Packing Slip | Code-audited | 9.0 | 9.0 | 9.0 | 9.0 | 9.5 | 8.5 | 9.0 | **9.0 / 10** |
| Admin Customers, Segments & Support (`/admin/customers/*`, `/support/*`) | Code-audited | 9.0 | 9.0 | 9.0 | 9.0 | 9.0 | 8.5 | 9.0 | **8.9 / 10** |
| Admin Payments, Refunds, Reconciliation & Delivery | Code-audited | 9.0 | 9.0 | 9.0 | 9.0 | 9.0 | 8.5 | 9.0 | **8.9 / 10** |
| Admin Discounts, Campaigns & Storefront CMS (`/admin/storefront/*`) | Screenshot + Code | 8.5 | 9.0 | 8.0 *(3-pane width)* | 9.0 | 9.0 | 8.0 | 9.0 | **8.6 / 10** |
| Admin Analytics & Business Reports (`/admin/analytics/*`, `/reports/*`) | Screenshot + Code | 9.0 | 9.5 | 9.0 | 9.0 | 9.5 | 8.5 | 9.5 | **9.1 / 10** |
| Admin Staff, Roles, Permissions, Security & Store Settings (`/admin/settings/*`) | Code-audited | 9.0 | 9.0 | 9.0 | 9.0 | 9.5 | 8.5 | 9.0 | **9.0 / 10** |
