# Security Audit Events Architecture

## 1. Append-Only Security Event Ledger (`security_audit_events`)

All authentication, MFA, session, invitation, role, permission, and security-policy events are persisted to `security_audit_events` in PostgreSQL 16 via `SecurityAuditService`.

### Application & API Invariants

- **Append-only access:** `@jerseytz/api` exposes **only** `GET /api/v1/admin/security/audit-events` and `GET /api/v1/admin/security/audit-events/:id` (guarded by `@RequirePermissions('audit_logs.read')`). Zero `UPDATE` or `DELETE` endpoints or service methods exist on `security_audit_events`.
- **Automatic recursive secret redaction:** Every `metadata` payload is scrubbed through `redactSensitiveValues` (`@jerseytz/domain`) before database persistence, guaranteeing passwords, Argon2id hashes, TOTP secrets, recovery codes, OTPs, session tokens, and CSRF secrets are never written to audit rows.
- **Correlation tracing:** Every audit record captures `request_id` (`X-Request-Id` correlation middleware), `ip_address`, `actor_type`, `actor_staff_id` / `actor_customer_id`, `outcome` (`success`, `denied`, `failed`), and UTC `created_at`.

---

## 2. Recorded Event Catalog

| Category                | Event Type Examples                                                                                                                                                                                                                                                                                                                             |
| :---------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Customer Auth**       | `customer.registered`, `customer.verification.confirmed`, `customer.login.succeeded`, `customer.login.failed`, `customer.login.denied_status`, `customer.logout`, `customer.logout_all`, `customer.password.changed`, `customer.password.recovery_requested`, `customer.password.reset`, `customer.contact.changed`, `customer.session.revoked` |
| **Staff Auth & MFA**    | `staff.owner.bootstrapped`, `staff.login.preauth_issued`, `staff.login.failed`, `staff.mfa.enrolled`, `staff.mfa.verified`, `staff.mfa.failed`, `staff.mfa.recovery_used`, `staff.mfa.recovery_regenerated`, `staff.mfa.reset`, `staff.password.changed`, `staff.logout`, `staff.logout_all`                                                    |
| **Staff & Invitations** | `staff.invitation.created`, `staff.invitation.resent`, `staff.invitation.revoked`, `staff.invitation.accepted`, `staff.updated`, `staff.roles.updated`, `staff.suspended`, `staff.reactivated`, `staff.disabled`, `staff.session.revoked`                                                                                                       |
| **Roles & Security**    | `role.created`, `role.duplicated`, `role.updated`, `role.deleted`, `security.policy.updated`, `authz.denied`                                                                                                                                                                                                                                    |
