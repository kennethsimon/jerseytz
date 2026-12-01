# 04 — End-to-End Functional & Workflow Audit

This document traces the **20-step Customer Purchasing Journey** and **8 Administrative Operational Journeys** against actual repository code, automated test execution (`35/35` passing in `admin/`), and live HTTP probes against `127.0.0.1:3000` and `127.0.0.1:3001`, followed by a complete inventory of simulated, disconnected, or non-functional interactions.

---

## 1. Customer Purchasing Journey Audit (20 Steps)

| # | Journey Step | Code Path Verified | Dev Mode Status | Prod Build Status (`NODE_ENV=production`) | Audit Findings & Gaps |
| :-: | --- | --- | --- | --- | --- |
| 1 | Land on homepage | `app/page.tsx` -> `Storefront.tsx` -> `readPublicStorefrontCms()` | **Works** (`200 OK`) | Static fallback only | CMS hero, flash sales, announcements & best-sellers load in dev; prod falls back to `defaultHomepageSections()` |
| 2 | Browse collections | `app/shop/[[...segments]]/page.tsx` -> `Catalogue.tsx` | **Works** (`200 OK`) | Static seed only | Club, national team, retro, new-arrivals, brand, league, and team scopes resolve cleanly |
| 3 | Search products | `app/search/page.tsx` -> `lib/search.ts` | **Works** (`200 OK`) | Static seed only | Instant client filtering + `localStorage` recent queries; PostHog redacts raw search text |
| 4 | Filter by club, league, brand, size, price | `components/shop/Catalogue.tsx` + `lib/shop.ts` | **Works** | Static seed only | Multi-facet URL-synced / client filters work; needs server-side query params on NestJS API for large catalogues |
| 5 | Open product detail page | `app/products/[slug]/page.tsx` -> `PurchasePanel.tsx` | **Works** (`200 OK`) | Static seed only | Dynamic SEO + `Product` JSON-LD rendered; contains pre-launch sample copy on price & return policy |
| 6 | Inspect size guide | `PurchasePanel.tsx` `<dialog>` + `/size-guide` | **Works** (`200 OK`) | Static fallback | Interactive cm/inch measurement modal + CMS size guide tables on `/size-guide` |
| 7 | Select edition & size | `PurchasePanel.tsx` + `lib/product-configuration.ts` | **Works** | Static seed only | Out-of-stock sizes disabled (`inventory === 0`); clamps quantity to available variant stock and `orderLimit` |
| 8 | Add jersey personalization | `PurchasePanel.tsx` (`none` / `player` / `custom`) | **Works** | Static seed only | Enforces `maxNameLength`, `minNumber`–`maxNumber`, squad presets, back-of-shirt preview, and `+{fee}` per unit |
| 9 | Save to wishlist | `WishlistButton` + `StorefrontShell.tsx` | **Works** | Browser-local only | Persisted in `localStorage['jerseytz-wishlist']`; no server sync yet (`GuestShoppingMerge` unimplemented) |
| 10 | Add to shopping bag | `BagProvider.tsx` (`localStorage['jerseytz-bag']`) | **Works** | Browser-local only | Distinct line keys separate plain vs personalized jerseys of the same SKU/size |
| 11 | Update bag quantities | `BagContents.tsx` | **Works** | Browser-local only | Recomputes line totals, personalization fees, and re-evaluates active promo codes |
| 12 | Apply discount code | `POST /api/discounts/evaluate` | **Works** | **Broken in prod** | Cross-origin protected (`403` verified); in prod evaluates against empty `initialDiscountsState()` instead of DB |
| 13 | Proceed to checkout | `app/checkout/page.tsx` -> `CheckoutFlow.tsx` | **Works** (`200 OK`) | Static config fallback | Respects `sysSettings.maintenance.availabilityMode` and guest checkout rules in dev |
| 14 | Enter Tanzania delivery address | `lib/checkout/tanzania.ts` + `useCheckoutDraft.ts` | **Works** | **Works** | Cascading Region -> District -> Ward selector + `+255` phone validation; PII kept out of `sessionStorage` |
| 15 | Select delivery option | `quoteDelivery()` + `readLocalCheckoutConfiguration()` | **Works** | Static rates only | Maps admin delivery zones/rates + free-delivery thresholds in dev; static fallback rates in prod |
| 16 | Select payment method | `app/(orders)/checkout/payment/page.tsx` | **Works** | Static methods only | Supports M-Pesa, Mixx by Yas, Airtel Money, HaloPesa, Card, and COD (respecting COD max cap & region eligibility) |
| 17 | Complete or simulate payment | `POST /api/checkout/simulate` | **Simulated** | **Disabled (`404`)** | Atomically creates order in `orders.json`, reserves stock in `inventory.json`, logs discount redemption & tax snapshot, creates `SIM-*` payment |
| 18 | View order confirmation | `/order-confirmation/[reference]?token=...` | **Works** | Unavailable without DB | Token-verified local order lookup renders line snapshots, personalization, tax, and payment reference |
| 19 | Track order | `/track-order` -> `POST /api/checkout/track` -> `/track-order/[ref]` | **Works** | **Disabled (`404`)** | Matches reference + normalized TZ phone/email and returns `trackingToken` |
| 20 | View order in customer account | `/account/orders/[reference]` | **Redirects (`307`)** | **Redirects (`307`)** | `AccountService` is `undefined`; UI only reachable via `/dev/account/orders/...` in development |

---

## 2. Administrative Operational Journeys Audit

All 8 operational journeys were verified against source implementations in `admin/lib/*/operations.ts`, API handlers in `admin/app/admin-api/*/route.ts`, and automated test suites (`35/35` passing in `356ms`):

1. **Catalogue & Media Lifecycle (`/admin/products`, `collections`, `teams`, `leagues`, `brands`):**
   - **Verified:** Create/edit product, generate S–2XL variants, assign club/national team (enforces category alignment), set `costPrice` for COGS, upload media (validates PNG/JPEG/WebP magic bytes via `validate.ts`), block deletion of active or order-referenced products, and project published records to storefront in dev.
2. **Inventory, Transfers & Stock Counts (`/admin/inventory/*`):**
   - **Verified:** Receive/adjust/damage stock with mandatory reason codes and idempotency keys, transfer stock across `loc-dar-main` and secondary locations while preserving total on-hand balance, run blind/guided stock counts with concurrent drift detection, and import/export validated CSVs.
3. **Order, Personalization, Quality Control & Fulfillment Lifecycle (`/admin/orders/*`, `/personalization/*`, `/fulfillment/*`):**
   - **Verified:** Create manual/draft orders, convert draft to active order, reserve stock, auto-generate `PersonalizationJob` rows for custom-printed jerseys, advance jobs (`queued -> in_progress -> qc_passed` or `qc_failed -> rework`), pack & partially/fully dispatch shipments, print HTML packing slips, and cancel unfulfilled orders (automatically releasing reserved stock, cancelling print jobs, and flagging paid orders for refund review).
4. **Returns, Cancellations & Refunds (`/admin/orders/returns/*`, `/admin/payments/refunds/*`):**
   - **Verified:** Create return requests, approve/reject, inspect returned merchandise (`restockable` vs `damaged` — personalized jerseys warned as non-returnable unless defective), restock inventory automatically when `restockable`, and initiate/approve/complete full or partial refunds capped at remaining refundable transaction balance.
5. **Payments & Statement Reconciliation (`/admin/payments/*`):**
   - **Verified:** Log manual mobile-money/bank/COD collections, retry failed attempts without duplicating orders, flag duplicate provider references or amount mismatches, and import CSV provider statements to auto-match against internal transactions (`matched`, `amount_mismatch`, `missing_internal`, `unmatched_internal`).
6. **Customer CRM, Dynamic Segments & Support Desk (`/admin/customers/*`, `/admin/support/*`):**
   - **Verified:** Normalize `+255` phone numbers, prevent duplicate customer emails/phones, compute LTV/order counts excluding cancelled/unpaid orders, evaluate dynamic segments (VIP, Dar es Salaam, Club supporters, Repeat buyers, Custom rules), and manage support tickets where `internal` staff notes are strictly stripped from customer-facing responses (`sanitizeTicketForCustomer`).
7. **Discounts, Campaigns, Flash Sales & Storefront CMS (`/admin/discounts/*`, `/marketing/*`, `/storefront/*`):**
   - **Verified:** Percentage, fixed TZS, BXGY (isolating free/discounted units accurately), and free-delivery promotions with stacking rules and redemptions ledger; flash sales with automatic `startAt`/`endAt` expiry; draft vs published homepage sections, announcements, navigation menus, custom pages, URL redirects (loop-checked), media dependency protection, and revision rollback.
8. **Analytics, Custom Reports, Staff RBAC & Store Settings (`/admin/analytics/*`, `/reports/*`, `/settings/*`):**
   - **Verified:** `13` analytics workspaces + `4` reporting workspaces in `Africa/Dar_es_Salaam` time with transparent partial/missing COGS indicators; `74` granular permissions, `12` role templates, last-owner protection, self-elevation prevention, location-scoped staff access, redacted audit logs, and live storefront maintenance/feature/tax/checkout configuration bridges (in dev).

---

## 3. Complete Inventory of Simulated, Disconnected & Non-Functional Elements

| Location | Element / Feature | Classification | Evidence & Required Production Replacement |
| --- | --- | --- | --- |
| `components/auth/AuthScreen.tsx` & `lib/auth/service.ts` | `/login`, `/register`, `/forgot-password`, `/verify`, `/reset-password` | **UI only (No transport)** | `AuthenticationService` is `undefined`; form clears secrets locally and shows `"currently unavailable"` banner. Replace with NestJS Customer Auth + OTP service. |
| `lib/account/service.ts` & `app/(account)/account/[[...segments]]/page.tsx` | `/account/*` live customer portal | **Disconnected (`307` redirect)** | `AccountService` is `undefined`, so `openAccount()` always returns `null`. Connect `<AccountScreen>` to `/api/v1/account/*`. |
| `lib/support/contact-service.ts` | Storefront `/contact` form submission | **Interface-only stub** | `ContactService` has no concrete implementation; wire `/contact` form to create a `SupportTicket` (`source: 'website'`) via `/api/v1/support/contact`. |
| `app/api/checkout/simulate/route.ts` | Storefront payment execution | **Simulated (Dev only)** | Generates `SIM-*` transaction references locally. Replace with `/api/v1/checkout/orders` + `/api/v1/payments/initiate` + signed aggregator webhooks. |
| `app/api/newsletter/subscribe/route.ts` | Storefront newsletter signup | **Local JSON only (`503` in prod)** | Records consent in `marketing.json` without sending confirmation email. Connect to NestJS Marketing module + Resend/SES double opt-in. |
| `admin/components/settings/*` & `notifications.ts` | Staff invitation emails, password reset emails, SMS/WhatsApp order alerts | **Simulated / Unconfigured** | Invitations store token metadata locally (`tokenPreview`) without dispatching email; SMS/WhatsApp channels are marked `Not configured` in `/admin/settings/integrations`. |
| `lib/analytics/posthog.ts` & `admin/lib/analytics/posthog.ts` | PostHog behavioural event dispatch | **Prepared / Env-gated no-op** | Cleanly buffers/drops events when `NEXT_PUBLIC_POSTHOG_KEY` is unset; ready to activate once PostHog project key is provisioned. |
| `PurchasePanel.tsx` & `app/products/[slug]/page.tsx` | PDP pricing, printing & return policy copy | **Placeholder pre-launch text** | Contains `"Sample prices and sizes · Stock unverified"`, `"Sample printing fee"`, and `"Return terms are pending"`. Replace with live stock status and CMS/settings-driven return window copy. |
| `app/(support)/[page]/page.tsx` | `GET /faq` URL | **Missing alias (`404`)** | Support page slug is `/help`; add permanent redirect `/faq -> /help`. |
