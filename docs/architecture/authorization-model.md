# Authorization Model — Default-Deny RBAC, Delegation & Location Scopes

## 1. Global Default-Deny Guard (`DefaultDenyAuthorizationGuard`)

`DefaultDenyAuthorizationGuard` is registered globally as an `APP_GUARD` in `PermissionsModule`. Every NestJS controller action in `@jerseytz/api` **must** declare either `@Public()` or an explicit `AUTH_POLICY_KEY` decorator:

- `@CustomerAuthenticated()` — requires an active `jtz_cust_sid` session; rejects staff cookies (`401`).
- `@StaffPreauthOrFull()` — permitted strictly on `/api/v1/auth/staff/{me,logout,mfa/*}`.
- `@StaffAuthenticatedOnly()` — requires a full MFA-verified `jtz_staff_sid` session; rejects `jtz_staff_preauth` with `403 MFA_VERIFICATION_REQUIRED`.
- `@RequirePermissions(...perms)` / `@RequireAnyPermission(...perms)` — requires full MFA-verified staff session **and** resolved active permissions (`satisfiesPermissionPolicy`); empty permission arrays fail closed (`false`).
- `@RequireLocationScope('locationCode')` — enforces warehouse/store location scope (`all`, `selected`, `none`), returning `403 LOCATION_SCOPE_DENIED` when out of scope.

An automated route-metadata introspection test in `apps/api/test/e2e/identity-rbac.e2e.spec.ts` scans every controller method in `AppModule` and fails CI if any handler lacks `@Public()` or `AUTH_POLICY_KEY`.

---

## 2. Canonical Registry: 88 Granular Permissions & 12 System Roles

Shared across `@jerseytz/domain`, `@jerseytz/api`, and `apps/admin`:

- **88 granular permissions** across **14 modules** (`overview`, `catalogue`, `inventory`, `orders`, `fulfillment`, `personalization`, `customers`, `support`, `payments`, `refunds`, `marketing`, `cms`, `analytics`, `settings`), with upstream dependency validation (`findMissingPermissionDependencies`) and sensitivity classifications.
- **12 system role templates** synchronized idempotently via `PermissionsSyncService`:
  1. `role-owner` (`system_owner`, protected, all 88 permissions, `all` locations)
  2. `role-admin` (`default_template`, protected)
  3. `role-store-manager`
  4. `role-catalogue-manager`
  5. `role-inventory-manager`
  6. `role-sales-rep`
  7. `role-personalization-operator`
  8. `role-fulfillment-officer`
  9. `role-finance-officer`
  10. `role-marketing-manager`
  11. `role-customer-support`
  12. `role-analyst`

Custom roles created by authorized staff (`roles.manage`) start with zero permissions (least privilege) and are preserved untouched across application restarts and canonical sync runs.

---

## 3. Privilege Escalation & Concurrent Last-Owner Invariants

1. **Role Delegation (`evaluateRoleDelegation`):** Non-owners cannot create, edit, duplicate, or assign `system-owner` or `protected` roles, nor can any staff member grant a role containing a permission they do not personally hold.
2. **Hierarchy Guard (`evaluateStaffHierarchyGuard`):** Staff cannot modify their own roles or suspend/disable/reset MFA on themselves; non-owners cannot modify, suspend, revoke sessions, or reset MFA on any Store Owner.
3. **Serialized Last-Active-Owner Lock:** Any role change, suspension, or disablement affecting an active Store Owner executes inside a PostgreSQL `Serializable` transaction locking all active owner rows via `SELECT id FROM staff_members WHERE is_owner = true AND status = 'active' FOR UPDATE`, guaranteeing active owner count never drops to `0` (`409 LAST_OWNER_PROTECTED`).
