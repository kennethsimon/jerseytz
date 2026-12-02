# Identity, Session & MFA Environment Variables

Validated at startup via `apps/api/src/config/env.schema.ts` (Zod). Staging and production fail closed if cryptographic secrets are missing or weak.

| Variable                                                            |       Required in Prod        | Default (Dev)            | Purpose                                                                                                                    |
| :------------------------------------------------------------------ | :---------------------------: | :----------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `MFA_ENCRYPTION_KEY`                                                |            **Yes**            | Dev-only 64-hex fallback | 64-char hex (`32` bytes) AES-256-GCM key encrypting `staff_mfa_credentials` TOTP secrets at rest                           |
| `AUTH_CHALLENGE_HMAC_SECRET`                                        |            **Yes**            | Dev-only fallback        | `>=32` char secret for domain-separated HMAC-SHA256 digests of customer OTPs & staff recovery codes                        |
| `CUSTOMER_SESSION_IDLE_MINUTES`                                     |              No               | `10080` (`7d`)           | Sliding idle timeout for `jtz_cust_sid`                                                                                    |
| `CUSTOMER_SESSION_ABSOLUTE_HOURS`                                   |              No               | `720` (`30d`)            | Maximum absolute lifetime for `jtz_cust_sid`                                                                               |
| `STAFF_PREAUTH_TIMEOUT_MINUTES`                                     |              No               | `10`                     | Lifetime of restricted pre-MFA `jtz_staff_preauth` cookie                                                                  |
| `VERIFICATION_CODE_TTL_MINUTES`                                     |              No               | `10`                     | Expiration window for customer email/SMS OTP challenges                                                                    |
| `PASSWORD_RESET_TTL_MINUTES`                                        |              No               | `30`                     | Expiration window for verified customer password reset tokens                                                              |
| `CORS_ALLOWED_ORIGINS`                                              |            **Yes**            | Local loopback origins   | Explicit origin allowlist enforced by CORS, Next.js BFF proxies, and `CookieCsrfService`                                   |
| `INTERNAL_API_BASE_URL`                                             |          Recommended          | `http://127.0.0.1:3002`  | Upstream NestJS origin used by Storefront & Admin server components and `/api/v1/[...path]` BFF proxies                    |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` |           Optional            | Unset                    | Transactional email transport (`nodemailer`); when unset in prod, delivery is recorded honestly as `provider_unconfigured` |
| `SMS_WEBHOOK_URL` / `SMS_API_KEY` / `SMS_SENDER_ID`                 |           Optional            | Unset                    | Tanzania SMS gateway transport; never fabricates delivery success when unconfigured                                        |
| `ENABLE_DEV_AUTH_SANDBOX`                                           | **Forbidden in Prod/Staging** | `false`                  | Enables `/api/v1/dev/testing/outbox` strictly in `development`/`test` for E2E verification                                 |

Generate production secrets via OpenSSL:

```bash
# MFA_ENCRYPTION_KEY (32 bytes = 64 hex chars)
openssl rand -hex 32

# AUTH_CHALLENGE_HMAC_SECRET
openssl rand -base64 48
```
