# Phase 12.2 Implementation Report — Production Authentication, Authorization, Staff Management, MFA & RBAC

- **Branch:** `feat/phase-12.2-identity-and-rbac` (branched from `feat/phase-12.1-backend-foundation`, commit `defc378`)
- **Date:** `2026-12-01`
- **Scope:** Production Customer & Staff Authentication, Argon2id Credentials, Opaque Database-Backed Sessions, TOTP MFA & Single-Use Recovery Codes, Single-Use Staff Invitations, Initial Store Owner CLI Bootstrap, 88-Permission / 12-Role RBAC & Delegation Engine, Location Scope Enforcement, Append-Only Security Audit Ledger, Storefront & Admin BFF Integration, OpenAPI Client Sync, and Multi-Layer Automated Verification.

---

## 1. Executive Summary

Phase 12.2 replaces development-only identity placeholders across JerseyTZ with a genuine, database-backed identity and authorization control plane on NestJS 12, PostgreSQL 16, Prisma 6, and Redis:

1. **Complete Identity Separation:** Customer accounts (`customers`, `customer_sessions`, `jtz_cust_sid`) and administrative staff accounts (`staff_members`, `staff_sessions`, `jtz_staff_sid` + restricted `jtz_staff_preauth`) are isolated physically, cryptographically, and at the guard layer (`DefaultDenyAuthorizationGuard`).
2. **Production Cryptography:** Passphrases use `@node-rs/argon2` (`Argon2id`, `m=19456 KiB, t=2, p=1`, `15`–`128` Unicode codepoints, `<= 512` UTF-8 bytes) with dummy-hash timing equalization and transparent rehash upgrades. TOTP secrets are encrypted at rest with **AES-256-GCM** (`MFA_ENCRYPTION_KEY`); session tokens, password-reset grants, and staff invitations store **only SHA-256 digests**; OTPs and recovery codes store **only domain-separated HMAC-SHA256 digests**.
3. **Granular 88-Permission RBAC, Delegation & Concurrency Safety:** Preserves all **88 granular permissions** across **14 modules** and **12 system role templates** (`role-owner` through `role-analyst`) in `@jerseytz/domain`, enforces privilege-escalation delegation rules (`evaluateRoleDelegation`), warehouse/store location scopes (`@RequireLocationScope`), and PostgreSQL `Serializable` + `SELECT ... FOR UPDATE` last-active-owner protection.
4. **Live Storefront & Admin Integration Preserving Production Fail-Closed Safety:** Storefront (`/login`, `/register`, `/verify`, `/forgot-password`, `/reset-password`, `/account/*`) and Admin (`/admin/login`, `/admin/mfa`, `/admin/accept-invite`, `/admin/settings/{staff,roles,permissions,security,activity}`, `/admin/profile/*`) operate against PostgreSQL via same-origin `/api/v1/[...path]` BFF proxies while unmigrated `.dev-data` commerce modules continue failing closed (`404`) in `NODE_ENV=production`.

---

## 2. Pre-Implementation Findings & Architectural Decisions

1. **Canonical Permission Count (`88` vs. Audit Estimate `74`):** Direct inspection of `packages/dev-persistence/src/settings/permissions.ts` confirmed **`88` unique `PERMISSION_IDS`** across `14` modules and `12` default role templates. Extracted verbatim to `@jerseytz/domain/rbac` so zero UI route gates or permission dependencies broke.
2. **Customer Passphrase Floor (`15` Characters):** `apps/storefront/lib/auth/validation.ts` already enforced `15`–`128` characters. Backend customer and default staff policies align on `15`–`128` characters without arbitrary composition rules.
3. **Opaque Server Sessions + Same-Origin Next.js BFF Proxies:** Selected over stateless JWTs to guarantee instantaneous session revocation on suspension, MFA reset, or password reset, while keeping `jtz_cust_sid` (`HttpOnly; SameSite=Lax`) and `jtz_staff_sid` (`HttpOnly; SameSite=Strict`) strictly host-only cookies with zero browser storage exposure.
4. **Idempotent MFA Setup Protection:** During Playwright browser verification under React 19 `StrictMode`, concurrent mount effects surfaced a potential double-enrollment race on `POST /api/v1/auth/staff/mfa/enroll`; resolved at both server (`StaffMfaService.beginEnrollment` reuses unverified pending secrets within a 10-minute window) and client (`useRef` guard).

---

## 3. PostgreSQL 16 Schema & Migration Summary

Migration `apps/api/prisma/migrations/20261201164000_identity_mfa_rbac_audit/migration.sql` adds **19 tables** and **7 enums**:

- **Customer Domain:** `customers` (with raw SQL `CHECK (normalized_email IS NOT NULL OR normalized_phone IS NOT NULL)`), `customer_credentials`, `customer_addresses`, `customer_sessions`, `customer_verification_challenges`, `customer_password_reset_tokens`.
- **RBAC & Governance:** `permissions`, `roles`, `role_permissions`, `store_security_policies`.
- **Staff & MFA Domain:** `staff_members`, `staff_credentials`, `staff_role_assignments`, `staff_location_scopes`, `staff_invitations` (with partial unique index `staff_invitations_unique_pending_email_idx` on `normalized_email WHERE status = 'pending'`), `staff_mfa_credentials` (with `last_used_timestep` replay counter), `staff_recovery_codes`, `staff_sessions`.
- **Audit & Notifications:** `security_audit_events` (append-only), `auth_notification_records`.

---

## 4. Implemented API Surface (`/api/v1/*`)

All endpoints documented in `apps/api/openapi.json` and synced to `packages/api-client/src/generated/openapi.d.ts`:

- **Customer Auth (`/api/v1/auth/customer/*`):** `POST register`, `POST login`, `GET me`, `POST logout`, `POST logout-all`, `GET verification/challenge`, `POST verification/{confirm,resend}`, `POST verification/{email,phone}/{request,confirm}`, `POST password/forgot`, `GET password/recovery-session`, `POST password/reset`, `POST password/change`.
- **Customer Account (`/api/v1/account/*`):** `GET overview`, `PATCH profile`, `PATCH preferences`, `GET/POST addresses`, `PATCH/DELETE addresses/:id`, `POST addresses/:id/default`, `GET security/sessions`, `DELETE security/sessions/:id`.
- **Staff Auth, Invitations & MFA (`/api/v1/auth/staff/*`):** `POST login`, `GET me`, `POST logout`, `POST logout-all`, `POST password/change`, `POST invitations/validate`, `POST invitations/accept`, `POST mfa/enroll`, `POST mfa/enroll/confirm`, `POST mfa/challenge`, `POST mfa/recovery`.
- **Admin Staff, Roles, Permissions, Security & Audit (`/api/v1/admin/*`):** `GET permissions`, `GET/POST roles`, `POST roles/:id/duplicate`, `GET/PATCH/DELETE roles/:id`, `GET/POST staff/invitations`, `POST staff/invitations/:id/{resend,revoke}`, `GET staff`, `GET/PATCH staff/:id`, `GET/PUT staff/:id/roles`, `POST staff/:id/{suspend,reactivate,disable}`, `GET staff/:id/sessions`, `DELETE staff/:id/sessions/:sessionId`, `POST staff/:id/sessions/revoke-all`, `GET staff/locations/:locationCode/access-check`, `POST security/mfa/recovery-codes/regenerate`, `POST security/mfa/reset`, `GET/PATCH security/policy`, `PATCH me/profile`, `GET me/sessions`, `DELETE me/sessions/:sessionId`, `GET security/audit-events`, `GET security/audit-events/:id`.

---

## 5. Remediation Backlog Mapping

| ID        |   Phase 12.2 Status    | Evidence                                                                                                                                                                                      |
| :-------- | :--------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `REM-003` |      **Resolved**      | Staff Argon2id auth, TOTP MFA, recovery codes, single-use invitations, CLI owner bootstrap, and `HttpOnly; SameSite=Strict` sessions live                                                     |
| `REM-004` | **Partially resolved** | Customer auth, `+255` phone/email normalization, OTP verification, recovery, profile, preferences, addresses & sessions live; `GuestShoppingMerge` & customer orders scheduled for Phase 12.4 |
| `REM-007` |      **Resolved**      | Global `DefaultDenyAuthorizationGuard` + `@RequirePermissions` + `@RequireLocationScope` verified across 100% of NestJS routes                                                                |
| `REM-010` | **Partially resolved** | Redis `AuthRateLimiterService` + `ApiThrottlerGuard` active on all auth/OTP/MFA/invitation routes                                                                                             |
| `REM-017` |      **Resolved**      | Global NestJS `ValidationPipe` (`whitelist` + `forbidNonWhitelisted`) active across all DTOs                                                                                                  |

Non-identity backlog items (`REM-001`, `REM-002` commerce tables, `REM-005` payments, `REM-008` R2 media, `REM-009`, `REM-012`, `REM-013`) remain explicitly deferred to Phases 12.3–12.10.

---

## 6. Verification Results Summary

- **Workspace Boundaries (`pnpm check:boundaries`):** `0` cross-app or circular violations.
- **ESLint, Prettier & TypeScript (`pnpm lint`, `pnpm format:check`, `pnpm typecheck`):** `0` errors across all 8 workspace packages and apps.
- **OpenAPI Client Drift (`pnpm api:client:check`):** `0` drift between `@jerseytz/api` and `@jerseytz/api-client`.
- **Unit Suites (`pnpm test`):** Passed (`@jerseytz/api` `20/20` unit tests including Argon2id, AES-256-GCM tamper detection, OTP HMAC, recovery codes, 88-permission registry, delegation & scope guards + all shared/storefront/admin domain suites).
- **Real PostgreSQL 16 + Redis Integration & Concurrency Suites (`pnpm test:api:integration`):** `17/17` passed (`CHECK` constraint, partial unique invitation index, 6-way registration race, 5-way OTP & password-reset single-use races, 6-way invitation acceptance race, concurrent mutual-owner-suspension `Serializable` + `FOR UPDATE` zero-owner prevention, 4-way recovery code race, custom role sync preservation).
- **API HTTP E2E & Multi-Actor RBAC Regression Matrix (`pnpm test:api:e2e`):** `12/12` passed (100% controller `@Public()` / `AUTH_POLICY_KEY` scan, CLI `bootstrap-owner` security checks, pre-MFA `403`, TOTP replay `409`, cross-customer IDOR `404`, customer/staff domain isolation, Support/Inventory/Admin/Owner/Suspended matrix, CSRF & Evil Origin `403`, rate limit `429`).
- **Production Builds & Playwright Browser E2E (`pnpm build` + `pnpm test:e2e`):** Passed across Customer Storefront auth/account, Staff MFA/invitations/RBAC, Dev Sync, Storefront/Admin Smoke, and Production Fail-Closed suites.
- **Security Audit (`pnpm audit --audit-level=high`):** `0` vulnerabilities.

---

## 7. Readiness for Phase 12.3 (Product Catalogue, Variants, Taxonomy & Media Backend)

With `DefaultDenyAuthorizationGuard`, `@RequirePermissions('products.read' | 'products.create' | ...)`, `@RequireLocationScope`, `SecurityAuditService`, and authenticated customer/staff sessions operational in `@jerseytz/api`, Phase 12.3 can immediately build PostgreSQL catalogue, clubs/teams, leagues, brands, collections, variants, and R2 media endpoints directly atop the verified authorization and audit foundation.
