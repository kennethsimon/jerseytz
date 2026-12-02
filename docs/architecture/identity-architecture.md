# Identity Architecture — Customer & Staff Separation

## 1. Architectural Overview

JerseyTZ strictly isolates **Customer Storefront Identity** from **Administrative Staff Identity** across database tables, session tokens, cookies, CSRF tokens, rate-limit buckets, and authorization decorators.

```mermaid
flowchart LR
  subgraph Storefront["Storefront (apps/storefront)"]
    CustBrowser["Customer Browser"] --> CustProxy["/api/v1/[...path] BFF Proxy"]
  end

  subgraph Admin["Admin Control Plane (apps/admin)"]
    StaffBrowser["Staff Browser"] --> StaffProxy["/api/v1/[...path] BFF Proxy"]
  end

  subgraph API["NestJS Backend (@jerseytz/api)"]
    Guard["DefaultDenyAuthorizationGuard"]
    CustAuth["CustomerAuthModule + CustomerIdentityModule"]
    StaffAuth["StaffAuthModule + StaffIdentityModule + RolesModule"]
    Audit["SecurityAuditModule"]
  end

  subgraph PG["PostgreSQL 16"]
    CustTables[("customers\ncustomer_credentials\ncustomer_sessions\ncustomer_addresses")]
    StaffTables[("staff_members\nstaff_credentials\nstaff_sessions\nstaff_mfa_credentials\nroles / permissions")]
    AuditTable[("security_audit_events")]
  end

  CustProxy --> Guard
  StaffProxy --> Guard
  Guard --> CustAuth --> CustTables
  Guard --> StaffAuth --> StaffTables
  CustAuth --> Audit --> AuditTable
  StaffAuth --> Audit
```

---

## 2. Architecture Decision Records (ADRs)

### ADR-12.2-01: Complete Physical & Cryptographic Separation of Customer vs. Staff Identity

- **Context:** Retail customers register publicly via email or Tanzanian mobile numbers (`+255`), whereas staff members hold privileged operational capabilities (pricing, inventory, refunds, security policies).
- **Decision:** Store customers and staff in distinct PostgreSQL tables (`customers` vs. `staff_members`), authenticate them via separate controllers (`/api/v1/auth/customer/*` vs. `/api/v1/auth/staff/*`), and issue distinct host-only cookies (`jtz_cust_sid` vs. `jtz_staff_sid`).
- **Consequences:** A compromised or forged customer flow can never authenticate against `/api/v1/admin/*`, and staff sessions never bleed into customer shopping/account endpoints.

### ADR-12.2-02: Argon2id Interactive Parameters & Passphrase Policy

- **Context:** Passwords require memory-hard resistance against GPU/ASIC cracking without introducing denial-of-service risk or arbitrary composition rules that encourage weak predictable substitutions.
- **Decision:** Hash all customer and staff passphrases with `@node-rs/argon2` (`Argon2id`, `memoryCost: 19456` KiB, `timeCost: 2`, `parallelism: 1`, `outputLen: 32`), enforce `15`–`128` Unicode codepoints (`<= 512` UTF-8 bytes), perform dummy-hash verification on unknown identifiers for timing equalization, and transparently upgrade legacy parameters upon login.

### ADR-12.2-03: Tanzania Phone & Email Canonical Normalization

- **Context:** Tanzanian customers enter phone numbers interchangeably as `0712 345 678`, `255712345678`, or `+255712345678`.
- **Decision:** Normalize all Tanzanian numbers to E.164 `+255XXXXXXXXX` via `@jerseytz/domain` (`parseNormalizedIdentifier`) and all emails to trimmed lowercase RFC format prior to uniqueness checks, lookups, OTP binding, and rate limiting. PostgreSQL enforces a `CHECK` constraint (`customers_require_login_identifier_chk`) guaranteeing at least one normalized login identifier per customer.
