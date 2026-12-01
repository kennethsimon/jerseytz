# REST API Conventions (`/api/v1`)

## 1. Base Path & Versioning

- **Global Prefix & URI Versioning:** Configured in `apps/api/src/bootstrap.ts` via `app.setGlobalPrefix('api')` and `app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' })`.
- **Canonical Base Path:** `/api/v1` (e.g. `GET /api/v1/system/info`, `GET /api/v1/health/ready`). Unversioned routes (`/api/system/info`) return `HTTP 404`.
- **Resource Naming:** Plural nouns, kebab-case multi-word segments, hierarchical sub-resources only when ownership is strict (e.g. `/api/v1/catalogue/products/:slug`, `/api/v1/admin/inventory/adjustments`).

---

## 2. Response Envelopes & Documented Exceptions

### 2.1 Standard Resource Response

```json
{
  "data": {
    "name": "JerseyTZ API",
    "apiVersion": "1",
    "currency": "TZS",
    "timezone": "Africa/Dar_es_Salaam"
  }
}
```

### 2.2 Cursor-Paginated Collection Response (Default for Operational Feeds)

```json
{
  "data": [],
  "pagination": {
    "nextCursor": "eyJpZCI6IjAxOTM4YjBiLTAwMDAtNzAwMC04MDAwLTAwMDAwMDAwMDAwMSJ9",
    "hasNextPage": true,
    "limit": 25
  }
}
```

_(Bounded administrative tables that require explicit page numbers may use `OffsetPaginationQueryDto` / `OffsetPaginatedEnvelope<T>`.)_

### 2.3 Standardized Error Response (`GlobalExceptionFilter`)

Every `4xx` and `5xx` API error returns `ApiErrorResponseDto`:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "The submitted information is invalid.",
  "details": [
    {
      "field": "limit",
      "message": "limit must not be greater than 100"
    }
  ],
  "requestId": "req_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
}
```

### 2.4 Documented Envelope Exceptions

The following response types intentionally do **not** wrap payloads in `{ "data": ... }`:

1. **Health & Readiness Probes (`/api/v1/health*`):** Return direct probe status objects (`{ "status": "ok", ... }`) compatible with standard container orchestrators and `@nestjs/terminus`.
2. **Empty Responses (`HTTP 204 No Content`):** Return an empty body.
3. **Binary Streams & CSV/JSON Downloads:** Stream raw bytes with `Content-Type` and `Content-Disposition` headers.

---

## 3. Global Validation & Pagination Safety

1. **Single DTO Validation System:** `@jerseytz/api` standardizes on `class-validator` + `class-transformer` via `createGlobalValidationPipe()` (`src/common/pipes/validation.pipe.ts`) so runtime validation rules and `@nestjs/swagger` OpenAPI schemas stay unified:
   - `whitelist: true` and `forbidNonWhitelisted: true` (unexpected properties fail with `400 VALIDATION_ERROR`).
   - `forbidUnknownValues: true`.
   - `transformOptions: { enableImplicitConversion: false }` (explicit `@Type(() => Number)` decorators are required — prevents `"false"` string query params from coercing to truthy `true`).
   - Request JSON/URL-encoded body limit enforced at `1 MiB` (`BODY_LIMIT_BYTES`, configurable).
2. **Explicit Filter & Sort Whitelisting:** `CursorPaginationQueryDto` (`limit` `1–100`, default `25`, base64url `cursor`) and `OffsetPaginationQueryDto` provide shared pagination primitives. Future controllers must define explicit enum-validated `sortBy` and filter fields — generic arbitrary-column query builders are prohibited.
