# Backend Security Foundation

## 1. Implemented Security Controls (Phase 12.1)

1. **Startup Environment & Production Safety Validation (`src/config/env.schema.ts`):**
   - Validates all URLs, ports, log levels, rate limits, and origins at boot via Zod.
   - Calls `assertProductionSafetyInvariants()` (`@jerseytz/config`) to abort startup immediately if `JERSEYTZ_ADMIN_PREVIEW=1` or `JERSEYTZ_SIMULATE_PAYMENTS=true` is present in `staging` or `production`.
   - Rejects default development database credentials (`jerseytz_dev_only`) in `staging` and `production`.
2. **HTTP Security Headers (`Helmet` in `src/bootstrap.ts`):**
   - Disables `X-Powered-By`.
   - Emits strict API `Content-Security-Policy` (`default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-site`, and `Strict-Transport-Security` (`max-age=63072000; includeSubDomains; preload`) in `staging`/`production`.
   - Swagger UI (`/docs`) is **disabled by default in `staging` and `production`** (`SWAGGER_ENABLED=false`).
3. **Controlled CORS Policy:**
   - Allows only explicitly configured origins (`CORS_ALLOWED_ORIGINS`, defaulting to `STOREFRONT_URL` and `ADMIN_URL`).
   - Prohibits wildcard `*` origins at startup (`env.schema.ts`) because `credentials: true` is enabled for upcoming Phase 12.2 `HttpOnly` session cookies.
   - Unapproved browser `Origin` headers receive no `Access-Control-Allow-Origin` grant.
   - _Reminder:_ CORS is browser origin isolation, **never** a substitute for authentication, RBAC, or CSRF verification.
4. **Redis-Backed Distributed Rate Limiting (`ApiThrottlerGuard` + `RedisThrottlerStorage`):**
   - Atomic Lua `INCR` + `PEXPIRE` sliding counters in Redis (`rl:<tier>:<ip>`) shared across API replicas, returning `HTTP 429` (`RATE_LIMIT_EXCEEDED`) when exceeded.
   - Graceful bounded local fallback map (`<= 5,000` entries) if Redis experiences transient unavailability, preventing cascading `500` outages while maintaining per-instance abuse caps.
   - Health probes (`/api/v1/health*`) are decorated with `@SkipThrottle()` so orchestrator probes cannot self-throttle.
5. **Trusted Reverse Proxy Discipline (`TRUST_PROXY`):**
   - `TRUST_PROXY` defaults to `false`, meaning `ApiThrottlerGuard` reads the direct socket IP and ignores spoofed `X-Forwarded-For` headers.
   - In production behind a reverse proxy / load balancer (e.g. Cloudflare / ALB / Traefik), set `TRUST_PROXY=1` (exact trusted hop count) and configure firewall/security-group rules so port `3002` only accepts traffic from the reverse proxy.
6. **Zero Error or Log Secret Leakage:**
   - `GlobalExceptionFilter` strips stack traces, SQL, Prisma error metadata, and filesystem paths from all `5xx` and database error responses.
   - `LoggingModule` redacts `Authorization`, `Cookie`, `Set-Cookie`, passwords, tokens, API keys, connection URIs, customer emails, phones, and addresses (`src/infrastructure/logging/redaction.config.ts`).

---

## 2. Future Authentication & Authorization Boundary (Scheduled for Phase 12.2)

> **Honesty & Security Note:** Production customer authentication, staff authentication, MFA, and RBAC are **not yet implemented** in Phase 12.1. No fake JWT tokens, hardcoded users, or always-true guards exist in `@jerseytz/api`.

### Planned Phase 12.2 Architecture

- **Default-Deny Guard Strategy:** Phase 12.2 will register a global authentication guard that rejects every route with `401 UNAUTHORIZED` unless explicitly marked `@PublicEndpoint()` (`src/common/decorators/public.decorator.ts` — already applied to `/health*` and `/system/info`) or bound to an explicit audience (`@StaffAuth()`, `@CustomerAuth()`, `@SignedWebhook()`).
- **Separated Cookie Domains / Names:**
  - **Customer Sessions:** `jtz_cust_sid` (`HttpOnly; Secure; SameSite=Lax; Path=/`) backed by hashed session tokens in PostgreSQL + `Origin` / `X-CSRF-Token` mutation checks.
  - **Staff Sessions:** `jtz_staff_sid` (`HttpOnly; Secure; SameSite=Strict; Path=/`) with Argon2id password verification, mandatory TOTP MFA elevation for Owner/Super Admin/Finance roles, `@RequirePermissions(...)` (`88` granular permissions from `@jerseytz/contracts`), and `@LocationScope()` enforcement.
- **Endpoint-Specific Rate-Limit Tiers (Phase 12.2+):**
  - Global baseline: `100 req / 60s` per IP.
  - Auth login / OTP / order lookup: `5 req / 60s` per IP + normalized identifier.
  - Promo evaluation: `20 req / 60s` per IP.
  - Signed payment webhooks: Dedicated high-throughput tier verified via HMAC signature before body processing.
