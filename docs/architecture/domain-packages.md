# Shared Domain & Configuration Packages

## 1. `@jerseytz/contracts` (`packages/contracts`)

Framework-independent TypeScript schemas, constant tuples, DTOs, and lightweight runtime payload validators.

### Submodules

- `common`: `CurrencyCode` (`'TZS'`), `MoneyTzs`, `PayloadValidationError`, and runtime input validators (`isPlainObject`, `assertPlainObject`, `readRequiredString`, `readOptionalString`, `readOptionalNullableString`, `readSafeInteger`, `readBoolean`, `readStringArray`).
- `catalogue`: Jersey `sizes` (`XS`–`XXL`), `categories`, `stockStates`, `PublicProduct`, `PublishedCatalogue`, and `AdminCatalogueProduct` (explicitly separating admin-only `costPrice` from public storefront types).
- `inventory`: `DEFAULT_LOCATION_ID` (`'dev-main'`), `StockStatus`, `LocationType`, `LocationRecord`, `StockLevel`.
- `orders`: `OrderStatus`, `PaymentStatus`, `FulfillmentStatus`, `PersonalizationJobStatus`, `ReturnStatus`, `OrderPublicView`, `AppliedOrderDiscountSnapshot`.
- `customers`: `CustomerStatus`, `TicketStatus`, `TicketPriority`, `PublicTicketMessage`.
- `payments`: `paymentMethodList` (`mpesa`, `airtel`, `tigopesa`, `halopesa`, `card`, `bank`, `cod`), `paymentAttemptStatuses`, `refundStatuses`.
- `delivery`: `DeliveryZoneType`, `DeliveryMethodKind`, `ShipmentStatus`, `PublicCheckoutDeliveryOption`.
- `discounts`: `discountTypes`, `discountMethods`, `EvaluableBasketLine`, `AppliedDiscountSummary`, `DiscountEvaluationResult`, `ActiveFlashSaleSummary`.
- `storefront`: `HomepageSection` union, `defaultHomepageSections()`, `AnnouncementBar`, `NavigationConfig`, `ContentPage`, `FaqCategoryRecord`, `SizeChartRecord`, `PublicStorefrontCms`.
- `identity`: All `88` granular `PERMISSION_IDS` across `14` permission modules (`GranularPermission`), `RoleTemplateType`, `LocationAccessMode`.
- `settings`: `PublicStoreConfiguration` (safe public subset of store/tax/maintenance/feature flags).

---

## 2. `@jerseytz/domain` (`packages/domain`)

Pure, deterministic TypeScript business logic with zero I/O, zero `Date.now()` side effects unless injected, and zero framework dependencies (depends only on `@jerseytz/contracts`).

### Submodules

- `money`: Integer TZS formatting (`formatTzs`, `formatPrice`), integer validation (`isSafeTzsInteger`, `assertSafeTzsInteger`), proportional discount allocation (`allocateProportionalTzs`), and VAT-inclusive / VAT-exclusive tax computation (`calculateConfiguredTax`).
- `geography`: Tanzania NBS Regions, Districts, and Wards dataset (`tanzania-locations.json`) + hierarchical lookup and validation (`regions`, `districtsFor`, `wardsFor`, `isValidTanzaniaAddressHierarchy`) + E.164 `+255` phone & mobile-money number normalization (`normalizeTanzaniaPhone`, `normalizeMobileMoneyPhone`).
- `personalization`: Shirt name (`A–Z`, spaces, `.`, `-`, `'`) and squad number (`1–99` or store-configured range) normalization and validation (`validatePrint`, `normalizePrintName`).
- `catalogue`: Edition/gallery resolution, collection rule evaluation, and Swahili/English search term normalization.
- `inventory`: Available stock (`onHand - reserved - unavailable`), stock status classification, and basket quantity clamping (`clampOrderableQuantity`).
- `delivery`: Deterministic regional/district/ward delivery rate and threshold-based free-shipping calculation (`quoteDelivery`).
- `discounts`: Schedule window evaluation (`isScheduleActive`) and flash-sale status calculation (`effectiveFlashSaleStatus`).
- `orders`: Allowed order state-machine transitions and customer-safe ticket note filtering (`filterCustomerVisibleMessages`).
- `validation`: Safe JSON-LD `<script>` serializer (`serializeSafeJsonLd`, escaping `<`, `>`, `&`, `U+2028`, `U+2029`) and spreadsheet-formula-safe CSV cell escaping (`escapeFormulaSafeCsvCell`, `serializeFormulaSafeCsv`).

---

## 3. `@jerseytz/config` (`packages/config`)

Centralized runtime environment validation and HTTP security policy builders.

### Exports

- `resolveRuntimeEnvironment`, `isAdminPreviewEnabled`, `isPaymentSimulationEnabled`, `assertProductionSafetyInvariants` — guarantees mock preview and payment simulation flags cannot activate in `staging` or `production`.
- `readSiteOrigin`, `readStorefrontOrigin`, `readAdminOrigin` — validates origin URLs (`http:` / `https:`).
- `findMonorepoRoot`, `resolveDevDataDirectory`, `resolveStorefrontPublicDirectory` — resolves workspace paths consistently regardless of working directory (`apps/storefront`, `apps/admin`, or root test runner).
- `buildBaselineSecurityHeaders` — generates `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, enforced `Content-Security-Policy` (`frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`), `Content-Security-Policy-Report-Only`, and production `Strict-Transport-Security`.
- `isSameOriginRequest` — CSRF origin validation supporting both exact URL origin match and `Host` + protocol verification across `127.0.0.1` / `localhost` Next.js 16 dev servers.
