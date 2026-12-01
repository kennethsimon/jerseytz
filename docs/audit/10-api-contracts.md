# 10 — Versioned REST API Contracts & Frontend Integration Map

---

## 1. Global API Conventions

- **Base URL:** `https://api.jerseytz.co.tz/api/v1` (or proxied same-origin via Next.js `/api/v1/*` rewrites to avoid CORS preflights and enable `SameSite=Lax` cookies).
- **Authentication & CSRF:**
  - **Storefront Customers:** `HttpOnly; Secure; SameSite=Lax; Path=/` opaque session cookie (`jtz_cust_sid`) + `Origin` verification + `X-CSRF-Token` double-submit header on state-changing methods (`POST`, `PATCH`, `PUT`, `DELETE`).
  - **Admin Staff:** Separate `HttpOnly; Secure; SameSite=Strict; Path=/` session cookie (`jtz_staff_sid`) + TOTP MFA elevation claim + `@RequirePermissions('<domain>.<action>')` & `@LocationScope()` server guards.
  - **Payment Webhooks:** Unauthenticated cookie-less `POST /api/v1/webhooks/payments/:provider` verified via raw-body HMAC signature + timestamp window + `provider_event_id` idempotency constraint.
- **Currency & Time:** All monetary fields are integer Tanzanian Shillings (`amountTzs: 85000`); all timestamps are UTC ISO-8601 (`2026-12-01T09:15:00.000Z`), with analytics queries accepting `tz=Africa/Dar_es_Salaam`.
- **Idempotency & Tracing:** Mutations affecting orders, inventory, payments, refunds, or invitations require `Idempotency-Key: <uuid-v4>`. Every response returns `X-Request-Id`.
- **Standard Pagination & Error Envelope:**
  ```json
  // Paginated Response
  { "data": [], "meta": { "nextCursor": "eyJpZCI6...", "total": 142, "limit": 25 } }

  // Error Response (HTTP 4xx / 5xx)
  {
    "error": {
      "code": "INVENTORY_INSUFFICIENT_STOCK",
      "message": "Only 1 unit of Argentina 2026 Home Jersey (Size M) remains in stock.",
      "details": [{ "field": "items[0].quantity", "available": 1 }],
      "requestId": "req_01J..."
    }
  }
  ```

---

## 2. Storefront & Customer Account Endpoints (`/api/v1/*`)

| Method & Path | Auth | Idempotent? | Request / Query Summary | Response Summary & Transaction Notes |
| --- | --- | :---: | --- | --- |
| `GET /storefront/shell` | Public | N/A | — | Published announcements, nav menus, footer, SEO defaults, `PublicStoreConfiguration` (`revalidate: 60`, tag `cms-shell`) |
| `GET /storefront/home` | Public | N/A | — | Visible published homepage sections, hydrated showcase products, active flash sales, best-seller IDs |
| `GET /storefront/pages/:slug` | Public | N/A | `slug` | Published CMS page blocks, FAQs, size guides, or `301`/`302` redirect target |
| `GET /catalogue/products` | Public | N/A | `category, team, league, brand, size, inStock, minPrice, maxPrice, q, sort, cursor, limit` | Paginated `PublicProductSummary[]` with real-time `availableStock` |
| `GET /catalogue/products/:slug` | Public | N/A | `slug` | Full `PublicProductDetail` (variants, editions, cleared media, personalization rules, squad players, size chart) |
| `GET /catalogue/collections/:slug` | Public | N/A | `slug, filters...` | Collection metadata + paginated matching products |
| `GET /catalogue/sitemap-entries` | Internal | N/A | — | All active product slugs, collection slugs, team/brand slugs, and published CMS page slugs + `updatedAt` for `app/sitemap.ts` |
| `POST /discounts/evaluate` | Public / Optional Session | Yes (Read) | `{ items: [{ lineId, variantId, quantity, hasPrint }], code?, deliveryFeeTzs }` | Rate-limited (`20/min`); returns `BasketDiscountEvaluation` (`applied`, `rejected`, `merchandiseDiscountTzs`, `deliveryDiscountTzs`) |
| `POST /checkout/quote` | Public / Optional Session | Yes (Read) | `{ items, region, district, ward, deliveryMethodId, discountCode? }` | Authoritative server quote (`CheckoutQuote`: line prices, print fees, delivery rate, VAT snapshot, COD eligibility) |
| `POST /checkout/orders` | Public / Optional Session | **`Idempotency-Key`** | `{ draft, items, deliveryMethodId, discountCode? }` | **ACID Tx:** Validates maintenance mode, locks & reserves stock, records discount redemption, creates `Order` (`pending_payment`) + `PersonalizationJob`s, sets `HttpOnly` guest order cookie |
| `POST /payments/initiate` | Order Cookie or Customer Session | **`Idempotency-Key`** | `{ orderReference, instrument: { kind, provider?, phone? } }` | Calls `PaymentGatewayPort.initiate`, creates `PaymentTransaction`, returns `{ state, paymentReference, expiresAt }` |
| `GET /payments/:reference/status` | Order Cookie or Session | N/A | `reference` | Returns latest `PaymentState` (`awaiting-authorization`, `confirmed`, `failed`, `expired`) |
| `POST /orders/track` | Public (Rate-limited `5/min`) | N/A | `{ reference, method: 'phone' \| 'email', contact }` | Verifies normalized TZ phone/email, issues short-lived `HttpOnly` order tracking cookie, returns `{ ok: true, reference }` |
| `GET /orders/:reference` | Order Cookie or Customer Session | N/A | `reference` | Customer-safe order projection (snapshots, print jobs, shipments, timeline) |
| `POST /newsletter/subscribe` | Public (Rate-limited) | Yes | `{ email, explicitConsent: true, source }` | Upserts subscriber, logs consent timestamp/source, queues confirmation email |
| `POST /support/contact` | Public (Rate-limited) | **`Idempotency-Key`** | `{ name, email, phone, orderReference?, category, message }` | Creates `SupportTicket` (`source: 'website'`) + initial public message; replaces stubbed `ContactService` |
| `POST /auth/customer/register` | Public (`5/min`) | **`Idempotency-Key`** | `RegistrationRequest` (`firstName, lastName, phone, email, password, acceptedPolicies, marketingConsent`) | Hashes password (`Argon2id`), creates unverified customer + `VerificationChallenge`, dispatches SMS/email OTP |
| `POST /auth/customer/login` | Public (`5/min`) | N/A | `{ identifier, password }` | Sets `jtz_cust_sid` `HttpOnly` cookie; returns `AuthSession` |
| `POST /auth/customer/verify` | Challenge Cookie | N/A | `{ code }` | Verifies 6-digit OTP; activates customer or recovery grant |
| `POST /auth/customer/forgot-password` | Public (`3/min`) | N/A | `{ identifier }` | Enumeration-safe `200 OK`; sends recovery OTP if account exists |
| `POST /auth/customer/reset-password` | Recovery Cookie | N/A | `{ password }` | Rotates password hash, revokes prior sessions |
| `POST /auth/customer/logout` | Customer Session | Yes | — | Revokes session & clears `jtz_cust_sid` |
| `POST /account/merge-guest` | Customer Session | **`Idempotency-Key`** | `{ bag, wishlist, checkoutLocation }` | Implements `GuestShoppingMerge`: merges guest bag/wishlist & links matching verified email/phone guest orders |
| `GET /account/overview` | Customer Session | N/A | — | Profile, default address, recent orders, saved preferences (`AccountService.readAccount`) |
| `GET /account/orders` & `GET /account/orders/:ref` | Customer Session | N/A | `cursor, limit` | Ownership-scoped order history & detail |
| `POST /account/addresses`, `PATCH /account/addresses/:id`, `DELETE /account/addresses/:id` | Customer Session | Yes | `AddressInput` | CRUD + default address toggle |
| `PATCH /account/profile`, `PATCH /account/preferences`, `POST /account/change-password` | Customer Session | Yes | Profile / prefs / `{ currentPassword, password }` | Scoped to `session.customer.id` |
| `GET /account/support`, `POST /account/support`, `POST /account/support/:id/messages` | Customer Session | **`Idempotency-Key`** | Ticket creation & customer reply | Strictly projected through `sanitizeTicketForCustomer` |
| `GET /account/returns`, `POST /account/returns` | Customer Session | **`Idempotency-Key`** | Return request on delivered order | Enforces return window & personalized-jersey policy |

---

## 3. Administrative & Webhook Endpoints (`/api/v1/admin/*` & `/api/v1/webhooks/*`)

Every `/api/v1/admin/*` endpoint enforces `StaffSessionGuard` + `PermissionsGuard` + `LocationScopeGuard` and writes a redacted `audit_logs` record on mutations:

| Domain | Endpoints | Granular Permission(s) | Key Transactional / Validation Rules |
| --- | --- | --- | --- |
| **Staff Auth & Profile** | `POST /admin/auth/login`, `POST /admin/auth/mfa/verify`, `POST /admin/auth/logout`, `POST /admin/auth/accept-invite`, `GET /admin/me`, `PATCH /admin/me/{profile,security,notifications,preferences}`, `DELETE /admin/me/sessions/:id` | Authenticated staff (public on login/accept-invite) | Enforces MFA requirement for Owner/Super Admin/Finance roles; revokes sessions on password/role change |
| **Dashboard** | `GET /admin/dashboard` | `dashboard.view` | Range-filtered KPIs, operational queues (pending payment, print queue, low stock, open returns/tickets) |
| **Catalogue & Taxonomy** | `GET/POST /admin/products`, `GET/PATCH/DELETE /admin/products/:id`, plus CRUD on `/admin/collections`, `/admin/teams`, `/admin/leagues`, `/admin/brands` | `products.view/create/edit/delete`, `collections.manage`, `taxonomy.manage` | Blocks deletion if referenced by orders/campaigns; triggers `revalidateTag('catalogue')` on publish |
| **Media Library** | `POST /admin/media/upload-intent`, `POST /admin/media/confirm`, `GET /admin/media`, `PATCH/DELETE /admin/media/:id` | `media.manage` | R2 presigned upload + server magic-byte check; blocks deleting media used in products/banners |
| **Inventory** | `GET /admin/inventory`, `GET /admin/inventory/:variantId`, `GET /admin/inventory/movements`, `POST /admin/inventory/adjustments`, `POST /admin/inventory/transfers`, `GET/POST /admin/inventory/stock-counts`, `POST /admin/inventory/stock-counts/:id/complete`, `GET/POST/PATCH /admin/inventory/locations`, `POST /admin/inventory/import-csv`, `GET /admin/inventory/export-csv` | `inventory.view`, `inventory.adjust`, `inventory.counts`, `inventory.locations` | Location-scoped via `LocationScopeGuard`; requires `Idempotency-Key` on adjustments/transfers; optimistic `version` check on counts |
| **Orders, Print, Fulfillment & Returns** | `GET/POST /admin/orders`, `GET/PATCH /admin/orders/:id`, `POST /admin/orders/:id/cancel`, `GET /admin/orders/:id/packing-slip`, `GET/PATCH /admin/personalization/:id`, `GET/POST /admin/fulfillments`, `PATCH /admin/fulfillments/:id/dispatch`, `GET/POST /admin/returns`, `PATCH /admin/returns/:id/{approve,inspect,complete}` | `orders.view/create/edit/cancel`, `personalization.manage`, `fulfillment.manage`, `returns.manage` | Single ACID tx across stock reservation/release, print job cancellation, shipment creation, and restock |
| **Payments, Refunds & Reconciliation** | `GET /admin/payments`, `POST /admin/payments/manual`, `POST /admin/payments/:id/verify`, `GET/POST /admin/refunds`, `PATCH /admin/refunds/:id/{approve,complete,reject}`, `POST /admin/reconciliation/import`, `GET/PATCH /admin/reconciliation/:id` | `payments.view/verify/reconcile`, `refunds.initiate/approve` | Dual-control option (initiator != approver for large refunds); caps refund at remaining captured balance |
| **Delivery** | `GET/POST/PATCH /admin/delivery/zones`, `/rates`, `/providers`, `/shipments`, `/settings` | `delivery.view/zones/rates`, `shipments.manage` | Prevents overlapping region/district zone rules |
| **Discounts, Marketing & CMS** | CRUD on `/admin/discounts`, `/admin/marketing/{campaigns,flash-sales,subscribers}`, `GET /admin/marketing/subscribers/export`, `GET/PUT /admin/cms/{homepage,navigation,seo,settings}`, `POST /admin/cms/homepage/publish`, `POST /admin/cms/revisions/:id/restore`, CRUD on `/admin/cms/{banners,announcements,pages,redirects}` | `discounts.*`, `marketing.*`, `subscribers.export`, `cms.view/edit/publish`, `seo.manage` | Loop detection on redirects; draft vs published isolation; triggers `revalidateTag('cms-shell')` |
| **Analytics & Reports** | `GET /admin/analytics/:workspace`, `GET/POST/DELETE /admin/reports/custom`, `GET /admin/reports/:id/export-csv`, `GET/PATCH /admin/reports/settings` | `analytics.view/finance/customers`, `reports.view/custom/export` | SQL aggregation in `Africa/Dar_es_Salaam`; strips COGS/profit columns if caller lacks `analytics.finance` |
| **Staff, Roles & Store Settings** | CRUD on `/admin/settings/{general,business,currency,taxes,orders,checkout,security,notifications,integrations,features,maintenance}`, `/admin/staff`, `/admin/staff/invitations`, `/admin/roles`, `GET /admin/audit-logs`, `POST /admin/data/export` | `settings.*`, `staff.*`, `roles.*`, `audit.view`, `data.export` | Protects last active Owner; blocks self-role elevation; logs redacted before/after diffs |
| **Payment Webhooks** | `POST /webhooks/payments/:provider` (`selcom`, `snippe`, `azampay`) | HMAC Signature + Timestamp + `provider_event_id` UK | **ACID Tx:** Inserts `payment_webhook_events`, transitions `payment_transactions` -> `paid`, transitions `orders` -> `confirmed`, queues customer SMS/Email |

---

## 4. Drop-In Frontend-to-Backend Integration Map

Zero UI rewrites are needed—only these adapter modules change:

| Existing Frontend File | Current Implementation | Target Drop-In Replacement |
| --- | --- | --- |
| `lib/local-catalogue.ts` | Reads `../admin/lib/catalogue/repository` in dev only | `fetch('/api/v1/catalogue/products', { next: { tags: ['catalogue'] } })` |
| `lib/local-cms.ts` | Reads `../admin/lib/storefront/repository` in dev only | `fetch('/api/v1/storefront/shell' \| '/home', { next: { tags: ['cms-shell'] } })` |
| `lib/checkout/local-config.ts` | Reads admin JSON files in dev only | `POST /api/v1/checkout/quote` + `/api/v1/storefront/shell` |
| `app/api/checkout/simulate/route.ts` | Local simulated checkout & `SIM-*` payment | Replaced by `POST /api/v1/checkout/orders` + `POST /api/v1/payments/initiate` |
| `lib/auth/service.ts` (`service = undefined`) | Unimplemented `AuthenticationService` | Concrete `HttpAuthenticationService` calling `/api/v1/auth/customer/*` |
| `lib/account/service.ts` (`service = undefined`) | Unimplemented `AccountService` | Concrete `HttpAccountService` calling `/api/v1/account/*` |
| `lib/support/contact-service.ts` | Interface-only `ContactService` | Concrete `HttpContactService` calling `POST /api/v1/support/contact` |
| `app/sitemap.ts` | Static `products` import | Fetches `GET /api/v1/catalogue/sitemap-entries` |
| `admin/lib/*/server.ts` & `admin/app/admin-api/*/route.ts` | Reads/mutates `admin/.catalogue/*.json` | Server components fetch NestJS `/api/v1/admin/*` forwarding `jtz_staff_sid` cookie; client mutations call `/api/v1/admin/*` |
