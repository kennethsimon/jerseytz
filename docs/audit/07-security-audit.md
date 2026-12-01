# 07 — Security, Privacy & Access Control Audit

---

## 1. Security Posture Summary

JerseyTZ demonstrates **thoughtful defensive engineering in its local development boundaries** (fail-closed preview gates, zero tokens in `localStorage`, CSRF `Origin` checks on all `POST` handlers, magic-byte upload verification, formula-safe CSV serialization, and PII redaction in audit logs and analytics), while having **expected pre-backend gaps** that must be closed before staging/production exposure.

| Severity | Count | Summary |
| --- | :---: | --- |
| **Critical (P0)** | `2` | Unimplemented production Staff Authentication + Customer Authentication (currently preview/stubbed) |
| **High (P1)** | `4` | Coarse RBAC on Phase 11.2–11.7 `/admin-api/*` POST routes; missing API rate limiting; missing `CSP`/`HSTS`/`X-Frame-Options` headers; unimplemented payment webhook HMAC & replay ledger |
| **Medium (P2)** | `3` | Order confirmation/tracking `token` exposed in URL query string; `11` unvalidated `as unknown` JSON payload casts; missing root `package-lock.json` (`npm audit` `ENOLOCK`) |
| **Low (P3)** | `1` | Root Next.js app leaves default `X-Powered-By: Next.js` header enabled |

---

## 2. Detailed Security Findings (Evidence-Based)

### SEC-01 (P0): Production Staff & Customer Authentication Not Yet Implemented
- **Evidence:** [admin/lib/access.ts](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/admin/lib/access.ts#L52-L75) fails closed (`notFound()`) whenever `NODE_ENV !== 'development' || JERSEYTZ_ADMIN_PREVIEW !== '1'`. [lib/auth/service.ts](file:///Users/kennethsimon/Documents/ChatGPT/jerseytz/lib/auth/service.ts#L49) sets `const service: AuthenticationService | undefined = undefined`.
- **Positive Verification:** Production builds **cannot** accidentally expose mock admin access unless an operator misconfigures both `NODE_ENV=development` and `JERSEYTZ_ADMIN_PREVIEW=1` in production.
- **Required Remediation:** Implement NestJS `StaffAuthModule` (`Argon2id`, mandatory MFA for Owner/Super Admin/Finance roles per `SecuritySettings`, `HttpOnly; Secure; SameSite=Lax` session cookies, session revocation) and `CustomerAuthModule` (email/phone + password or OTP). Strip `JERSEYTZ_ADMIN_PREVIEW` check in CI/CD production deployment guards.

### SEC-02 (P1): Legacy Coarse Access Guard on Phase 11.2–11.7 `/admin-api/*` Endpoints
- **Evidence:** While `/admin-api/settings` and `/admin-api/reports` call `await resolveActiveStaffContext()` and verify granular permissions (`staff.invite`, `reports.export`, etc.), earlier handlers (`/admin-api/catalogue`, `/admin-api/inventory`, `/admin-api/orders`, `/admin-api/customers`, `/admin-api/payments`, `/admin-api/delivery`, `/admin-api/discounts`, `/admin-api/storefront`) call synchronous `requireAdminPreview('...')` (`admin/lib/access.ts:58`), which always returns hard-coded `isOwner: true` in dev preview without inspecting `jerseytz_dev_staff_id`!
- **Live Verification:** Sending `POST /admin-api/settings` (`action: 'invite-create'`) with `Cookie: jerseytz_dev_staff_id=staff-support` returned `403 Forbidden` (granular guard worked). Sending `POST /admin-api/discounts` (`action: 'unknown'`) with `Cookie: jerseytz_dev_staff_id=staff-support` passed the auth guard and returned `400` (`Unsupported discount action`) rather than `403`.
- **Required Remediation:** Every NestJS admin controller route must use `@UseGuards(StaffSessionGuard, PermissionsGuard, LocationScopeGuard)` with `@RequirePermissions(...)` — never rely solely on UI route hiding in `<AdminShell>`.

### SEC-03 (P1): No Rate Limiting or Brute-Force Throttling on Public & Lookup Endpoints
- **Evidence:** `/api/checkout/track`, `/api/discounts/evaluate`, `/api/newsletter/subscribe`, and `/api/checkout/simulate` have no IP or identifier rate limiter.
- **Risk:** Enumeration of promo codes (`WELCOME10`, VIP codes), brute-force guessing of order references + phone numbers on `/track-order`, and newsletter spam.
- **Required Remediation:** Enable `@nestjs/throttler` backed by Redis (e.g., `5 req/min` per IP+identifier on `/auth/*` and `/orders/track`; `20 req/min` on `/discounts/evaluate`) plus Cloudflare WAF rules.

### SEC-04 (P1): Missing HTTP Security Headers (`CSP`, `HSTS`, `X-Frame-Options`, `Referrer-Policy`)
- **Evidence:** Root has no `next.config.ts`; `admin/next.config.ts` sets `poweredByHeader: false` only.
- **Risk:** Clickjacking against admin forms (`X-Frame-Options` / `frame-ancestors 'none'` missing) and referrer leakage of `?token=...` order URLs if external links are clicked.
- **Required Remediation:** Configure `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (`no-referrer` on order token pages), `Permissions-Policy`, and `Content-Security-Policy` (`frame-ancestors 'none'` on `/admin`) in both `next.config.ts` files.

### SEC-05 (P1): Payment Webhook Verification & Replay Ledger Required
- **Evidence:** `lib/checkout/payment-provider.ts` defines the `verifyWebhook({ rawBody, headers })` interface comment, with no implementation yet.
- **Required Remediation:** In NestJS `PaymentsWebhookController`, read raw unparsed `Buffer` body, verify provider HMAC-SHA256 / RSA signature + timestamp window (`<= 300s`), and insert `provider_event_id` into `payment_webhook_events` (`UNIQUE`) inside the same PostgreSQL transaction before transitioning `Order.paymentStatus` to `paid`.

### SEC-06 (P2): Guest Order `token` Passed in URL Query Parameter
- **Evidence:** `/order-confirmation/[reference]?token=...` and `/track-order/[reference]?token=...` (`app/(orders)/order-confirmation/[reference]/page.tsx:23`).
- **Risk:** Query tokens can appear in browser history, reverse-proxy access logs, or `Referer` headers.
- **Required Remediation:** Upon `/api/v1/checkout/orders` creation or `/api/v1/orders/track` verification, exchange the verification proof for a short-lived `HttpOnly; SameSite=Lax` signed order-access cookie scoped to `/order-confirmation` and `/track-order`, stripping `?token=` via `303` redirect.

---

## 3. Verified Security Controls Already Working Well

1. **CSRF / Cross-Origin Mutation Rejection (Verified Live):** Every `POST` handler in `/` and `/admin` checks `request.headers.get('origin') !== new URL(request.url).origin` and returns `403`. Live test (`Origin: https://evil.example` -> `POST /api/discounts/evaluate`) returned `403`.
2. **XSS Surface Review:** Grep across the entire repository found only **one** use of `dangerouslySetInnerHTML`: `app/products/[slug]/page.tsx` rendering `JSON.stringify(jsonLd)` (`Product` structured data). Escape `<` as `\u003c` inside `JSON.stringify(jsonLd).replace(/</g, '\\u003c')` so admin-entered product descriptions containing `</script>` can never break out of `<script type="application/ld+json">`.
3. **Media Upload Validation:** `admin/lib/catalogue/validate.ts` inspects binary magic bytes for JPEG (`FF D8 FF`), PNG (`89 50 4E 47`), and WebP (`RIFF....WEBP`), enforces `boundedBody` byte caps (`5MB`–`10MB`), and blocks SVG uploads (preventing stored XSS via uploaded SVG scripts).
4. **Spreadsheet Formula Injection Neutralization:** Both inventory/analytics/settings CSV exporters prefix cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote (`'`), verified by automated tests (`analytics-reports.test.mjs`, `settings-rbac-security.test.mjs`).
5. **PII & Internal Note Isolation:**
   - `sanitizeTicketForCustomer()` (`admin/lib/customers/model.ts`) strips internal staff notes, priority flags, and assignee metadata before returning support tickets to customers.
   - `redactSensitivePayload()` (`admin/lib/settings/operations.ts`) strips `password`, `secret`, `token`, `apiKey`, and `webhookSecret` keys before persisting `AuditLogEntry` diffs.
   - `lib/analytics/posthog.ts` strips email, phone, street address, and raw search query strings before emitting behavioural events.
6. **Dependency Vulnerability Audit:**
   - `admin/`: `npm audit` executed cleanly — **`0` vulnerabilities** (`0` critical, `0` high, `0` moderate, `0` low across `62` packages; Next `16.4.6`).
   - Root (`/`): Direct dependencies match `admin/` (`next@^16.0.0`, `react@^19.2.0`, `lucide-react@^0.468.0`), with zero third-party bloatware, though root `package-lock.json` must be generated and committed (`SEC-07`).
