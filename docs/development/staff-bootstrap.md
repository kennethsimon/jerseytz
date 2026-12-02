# Initial Store Owner Bootstrap Guide

## 1. Security Model

Production deployments **never** create default administrative accounts or hardcoded credentials during `prisma migrate deploy` or application startup. Instead, the initial Store Owner is provisioned explicitly via the controlled CLI script `apps/api/scripts/bootstrap-owner.ts`.

### Built-In Safeguards

1. **No CLI password flag:** Passing `--password` on the command line is rejected immediately so passphrases never enter shell history or process argument listings (`ps`).
2. **Duplicate-owner protection:** If an active Store Owner already exists in `staff_members`, bootstrap aborts unless `--allow-additional-owner` is explicitly passed.
3. **Mandatory first-login MFA enrollment:** Bootstrapped Owners start with `mfa_enrolled = false` under `mfa_policy = all-staff`, requiring TOTP authenticator enrollment on first sign-in at `/admin/login` → `/admin/mfa`.

---

## 2. Interactive Operator Execution

```bash
pnpm staff:bootstrap-owner \
  --email owner@jerseytz.co.tz \
  --first-name Kenneth \
  --last-name Simon
```

The CLI prompts interactively with hidden TTY echo for a passphrase (`15`–`128` characters), hashes it with Argon2id (`m=19456, t=2, p=1`), syncs all `88` canonical permissions and `12` system roles, assigns `role-owner`, and records `staff.owner.bootstrapped` in `security_audit_events`.

## 3. Non-Interactive Secret Manager Pipe (Vault / KMS)

```bash
JERSEYTZ_OWNER_BOOTSTRAP_PASSWORD_STDIN=1 \
  pnpm staff:bootstrap-owner \
  --email owner@jerseytz.co.tz \
  --first-name Kenneth \
  --last-name Simon < /run/secrets/initial_owner_passphrase
```
