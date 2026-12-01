# Logging, Request Correlation & Observability

## 1. Structured Logging (`LoggingModule` — `nestjs-pino`)

Configured in [`apps/api/src/infrastructure/logging/`](../../apps/api/src/infrastructure/logging/logging.module.ts):

- **Development (`stage === 'development'`):** Human-readable single-line `pino-pretty` output (`LOG_LEVEL=debug` by default).
- **Staging & Production (`stage === 'staging' | 'production'`):** Machine-parseable newline-delimited JSON (`LOG_LEVEL=info` by default) written strictly to `stdout` (12-factor container logging; no unapproved third-party log shippers).
- **Test (`stage === 'test'`):** `LOG_LEVEL=silent` by default so test output stays clean.
- **Logged Request Fields:** `req.id` (`requestId`), `req.method`, sanitized `req.url`, `res.statusCode`, `responseTime` (ms), and error classification on `4xx`/`5xx`. Complete request and response bodies are **never** logged by default.

### Mandatory Redaction Rules (`redaction.config.ts`)

Pino censors all matching paths with `[REDACTED]`:

- `req.headers.authorization`, `req.headers.cookie`, `req.headers["set-cookie"]`, `req.headers["x-api-key"]`, `req.headers["x-webhook-signature"]`, `res.headers["set-cookie"]`
- `password`, `passwordHash`, `currentPassword`, `newPassword`, `token`, `accessToken`, `refreshToken`, `totpSecret`, `secret`, `apiKey`, `webhookSecret`
- `databaseUrl`, `redisUrl`, `cardNumber`, `cvv`
- `phone`, `email`, `shippingAddress`, `streetAddress`
- Sensitive URL query parameters (`token`, `code`, `otp`, `email`, `phone`, `q`, `search`, `secret`, `signature`) via `sanitizeUrlQueryForLogs()`.

---

## 2. Request Correlation (`X-Request-Id`)

Implemented in [`RequestCorrelationMiddleware`](../../apps/api/src/common/middleware/request-correlation.middleware.ts) and [`resolveSafeRequestId`](../../apps/api/src/common/utils/request-id.util.ts):

1. Every incoming HTTP request is checked for `X-Request-Id`.
2. Externally supplied IDs are accepted **only** if they match `/^[A-Za-z0-9._-]{8,128}$/` (rejecting CRLF, spaces, control characters, and oversized strings to prevent log/header injection). Otherwise, a fresh `req_<uuid-v4>` is generated.
3. The correlation ID is attached to:
   - Structured Pino request & error logs (`req.id`)
   - Every HTTP response (`X-Request-Id` header)
   - Every `ApiErrorResponseDto` body (`requestId`)
   - `@jerseytz/api-client` outgoing requests (`correlationId` option)
   - BullMQ job payloads (`correlationId` field)

---

## 3. Health Probes, Timing & Graceful Shutdown

- **Latency Header:** `RequestTimingInterceptor` emits `Server-Timing: app;dur=<ms>` on responses.
- **Probes (`/api/v1/health*`):**
  - `/api/v1/health/live` — Process liveness (`200 OK`, `uptimeSeconds`); independent of DB/Redis blips so orchestrators do not restart healthy containers during transient DB maintenance.
  - `/api/v1/health/ready` — Traffic readiness (`200 OK` when PostgreSQL `SELECT 1` and Redis `PING` succeed; `503 Service Unavailable` when either fails).
  - `/api/v1/health` — Safe high-level summary without hostnames or connection URIs.
- **Graceful Shutdown (`app.enableShutdownHooks()`):** On `SIGTERM`/`SIGINT` (forwarded via `dumb-init` PID 1 in `apps/api/Dockerfile`), NestJS stops accepting new connections, completes in-flight HTTP requests, closes BullMQ workers, disconnects `PrismaService`, and quits `RedisService`.

---

## 4. Separation of Operational Observability vs Product Analytics

- **Operational Observability (Future Options):** OpenTelemetry (`@opentelemetry/sdk-node`), Prometheus `/metrics` scraping (restricted to internal VPC/cluster network), and Sentry error tracking can be wired into NestJS interceptors/filters when production hosting is provisioned in Phase 12.9–12.10.
- **Product Behavioural Analytics (PostHog):** Remains strictly separate from operational telemetry and continues enforcing PII/query redaction rules. PostgreSQL remains the sole source of truth for commercial and financial reporting.
