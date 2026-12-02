# Session Management, Cookie Security & CSRF Architecture

## 1. ADR-12.2-04: Server-Side Opaque Database Sessions over Stateless JWTs

- **Decision:** JerseyTZ uses **256-bit cryptographically random opaque session tokens** (`base64url`), storing **only SHA-256 digests** (`token_digest`) in PostgreSQL (`customer_sessions` and `staff_sessions`), paired with same-origin Next.js `/api/v1/[...path]` BFF proxy routes.
- **Rationale:**
  1. **Immediate server-side revocation:** Suspending a staff member, resetting a password, or revoking a device invalidates sessions instantaneously in PostgreSQL without waiting for JWT TTL expiry or maintaining fragile blocklists.
  2. **Zero browser token exposure:** `jtz_cust_sid`, `jtz_staff_sid`, and `jtz_staff_preauth` are strictly `HttpOnly` host-only cookies — never readable by JavaScript and never persisted in `localStorage` or `sessionStorage`.
  3. **Sliding idle + absolute lifetimes:** Every session enforces both `idle_expires_at` and `absolute_expires_at`.

---

## 2. Cookie Inventory & Security Attributes

| Cookie Name          | Domain Scope         | `HttpOnly` | `SameSite` |  `Secure`  | Purpose & Lifetime                                                          |
| :------------------- | :------------------- | :--------: | :--------: | :--------: | :-------------------------------------------------------------------------- |
| `jtz_cust_sid`       | Storefront host-only |    Yes     |   `Lax`    | Prod/HTTPS | Active customer session (`7d` idle / `30d` absolute default)                |
| `jtz_cust_csrf`      | Storefront host-only |     No     |   `Lax`    | Prod/HTTPS | Double-submit CSRF token bound to `customer_sessions.csrf_secret`           |
| `jtz_cust_challenge` | Storefront host-only |    Yes     |   `Lax`    | Prod/HTTPS | Short-lived (`10m`) OTP verification challenge binding                      |
| `jtz_cust_recovery`  | Storefront host-only |    Yes     |   `Lax`    | Prod/HTTPS | Short-lived (`30m`) verified password-reset grant                           |
| `jtz_staff_preauth`  | Admin host-only      |    Yes     |  `Strict`  | Prod/HTTPS | Restricted `10m` pre-MFA stage token (`mfa_enroll` or `mfa_challenge` only) |
| `jtz_staff_sid`      | Admin host-only      |    Yes     |  `Strict`  | Prod/HTTPS | Full MFA-verified staff session (`60m` idle / `12h` absolute policy-driven) |
| `jtz_staff_csrf`     | Admin host-only      |     No     |  `Strict`  | Prod/HTTPS | Double-submit CSRF token bound to `staff_sessions.csrf_secret`              |

---

## 3. Defense-in-Depth CSRF & Origin Enforcement

Every state-changing authenticated endpoint (`POST`, `PUT`, `PATCH`, `DELETE`) enforces two independent checks:

1. **Origin / Referer Allowlist:** Both Next.js BFF proxies (`apps/storefront/app/api/v1/[...path]/route.ts`, `apps/admin/app/api/v1/[...path]/route.ts`) and NestJS `CookieCsrfService` reject cross-origin requests whose `Origin` header is outside `CORS_ALLOWED_ORIGINS` (`403 CSRF_ORIGIN_DENIED`).
2. **Constant-Time Double-Submit Token Verification:** `X-CSRF-Token` header must match both the CSRF cookie and the server-stored session `csrf_secret` via constant-time digest comparison (`403 CSRF_TOKEN_INVALID`).

---

## 4. Mandatory Session Rotation & Revocation Triggers

- **MFA completion (`enroll/confirm`, `challenge`, `recovery`):** Atomically revokes the `jtz_staff_preauth` row and mints a fresh `jtz_staff_sid` token + `csrf_secret`.
- **Password change:** Rotates the caller's current session token and revokes all other sessions for that user.
- **Password reset:** Revokes **all** customer sessions and clears cookies without auto-login.
- **Staff suspension / disablement / MFA reset:** Immediately revokes **all** active sessions for the target staff member inside the same PostgreSQL transaction.
