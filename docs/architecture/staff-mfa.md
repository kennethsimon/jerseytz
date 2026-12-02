# Staff Multi-Factor Authentication (TOTP MFA & Recovery Codes)

## 1. Threat Model & Policy Enforcement

Administrative accounts control catalogue pricing, stock balances, customer PII, and security configuration. JerseyTZ enforces **RFC 6238 TOTP Multi-Factor Authentication** (`SHA-1`, `6` digits, `30s` period, `±1` window drift tolerance) backed by encrypted secrets and single-use recovery codes.

Store MFA policy (`store_security_policies.mfa_policy`) supports:

- `all-staff` _(default)_ — every staff member must enroll MFA before accessing `/admin`.
- `owners-and-admins` — mandatory for Store Owners and Administrators; optional enrollment available for other roles.
- `optional` — optional enrollment, except Store Owners created via `staff:bootstrap-owner` (who are required to enroll on initial login when policy requires).

---

## 2. Cryptographic Storage

1. **AES-256-GCM Secret Encryption at Rest:**
   - TOTP secrets (`20` random bytes, Base32 encoded for authenticator apps) are encrypted before database persistence using `MFA_ENCRYPTION_KEY` (`32`-byte key), a unique `96`-bit CSPRNG IV per encryption, and a `128`-bit GCM authentication tag (`v1:<iv>:<tag>:<ciphertext>`).
   - Pending enrollment secrets are stored in `pending_secret_encrypted` and promoted to `secret_encrypted` **only** after the staff member proves possession of a valid 6-digit TOTP code.
2. **Timestep Replay Prevention (`last_used_timestep`):**
   - `staff_mfa_credentials.last_used_timestep` records the monotonic `floor(unixSeconds / 30)` counter of the most recently accepted TOTP code.
   - Any attempt to replay the same (or an older) 6-digit TOTP code within the same 30-second window is atomically rejected (`409 MFA_CODE_REPLAYED`).
3. **Single-Use Recovery Codes (`staff_recovery_codes`):**
   - Enrollment confirmation generates **10** high-entropy formatted codes (`XXXX-XXXX-XXXX` over an unambiguous 32-character alphabet).
   - Plaintext codes are returned **once** in the confirmation response and never stored; PostgreSQL stores only `HMAC-SHA256(challengeSecret, "recovery:" + staffId + ":" + normalizedCode)`.
   - Consuming a recovery code executes an atomic conditional `UPDATE ... WHERE used_at IS NULL` inside a transaction and records `staff.mfa.recovery_used` in `security_audit_events`.

---

## 3. Pre-Authentication Stage Isolation

Password verification (`POST /api/v1/auth/staff/login`) never issues `jtz_staff_sid` when MFA enrollment or verification is required. Instead, it issues a `10`-minute `jtz_staff_preauth` cookie scoped exclusively to `/api/v1/auth/staff/{me,logout,mfa/*}`. Presenting `jtz_staff_preauth` to any `/api/v1/admin/*` endpoint returns `403 MFA_VERIFICATION_REQUIRED`.
