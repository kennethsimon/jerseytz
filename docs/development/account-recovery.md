# Account Recovery & Lockout Runbook

## 1. Customer Password Recovery

1. Customer submits email or Tanzanian mobile number at `/forgot-password` (`POST /api/v1/auth/customer/password/forgot`).
2. **Enumeration protection:** Unknown, suspended, or unverified contacts receive an indistinguishable `200` synthetic challenge response (`customer.password.recovery_ignored` logged internally) — unverified contact channels can never be used to hijack an account.
3. Verified active customers receive a `10`-minute 6-digit OTP (`purpose = password_recovery`) bound to `jtz_cust_challenge`.
4. Confirming the OTP (`POST /api/v1/auth/customer/verification/confirm`) issues a `30`-minute single-use `jtz_cust_recovery` grant (`SHA-256` hashed in `customer_password_reset_tokens`).
5. Submitting the new passphrase at `/reset-password` (`POST /api/v1/auth/customer/password/reset`) atomically marks `consumed_at`, updates the Argon2id hash, **revokes all active customer sessions**, clears cookies, and requires explicit sign-in at `/login`.

---

## 2. Staff MFA Recovery & Administrative MFA Reset

1. **Self-Service Single-Use Recovery Codes:**
   - Staff who replace or lose an authenticator device can click **"Use a recovery code instead"** on `/admin/mfa` (`POST /api/v1/auth/staff/mfa/recovery`).
   - Once signed in, staff should immediately visit `/admin/profile/security` to enroll a new authenticator or regenerate `10` fresh recovery codes (`POST /api/v1/admin/security/mfa/recovery-codes/regenerate`, requiring current password).
2. **Administrative MFA Reset (`security.manage`):**
   - If an employee loses both their authenticator and recovery codes, a Store Owner (or Administrator for non-owner staff) opens `/admin/settings/staff/[id]` → **Reset MFA** (`POST /api/v1/admin/security/mfa/reset`).
   - Requires the acting administrator's **current password** (step-up reauthentication), deletes existing MFA credentials & recovery codes, **revokes all active sessions** of the target staff member, logs `staff.mfa.reset`, and forces fresh TOTP enrollment on next login.
