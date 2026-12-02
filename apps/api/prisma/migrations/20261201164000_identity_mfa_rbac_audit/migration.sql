-- CreateEnum
CREATE TYPE "CustomerAccountStatus" AS ENUM ('pending_verification', 'active', 'suspended', 'disabled');

-- CreateEnum
CREATE TYPE "StaffAccountStatus" AS ENUM ('invited', 'active', 'suspended', 'disabled');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('pending', 'accepted', 'expired', 'revoked');

-- CreateEnum
CREATE TYPE "VerificationPurpose" AS ENUM ('registration', 'email_verification', 'phone_verification', 'password_recovery', 'contact_change');

-- CreateEnum
CREATE TYPE "VerificationChannel" AS ENUM ('email', 'phone');

-- CreateEnum
CREATE TYPE "SessionAudience" AS ENUM ('customer', 'staff_preauth', 'staff');

-- CreateEnum
CREATE TYPE "RoleKind" AS ENUM ('system_owner', 'default_template', 'custom');

-- CreateEnum
CREATE TYPE "LocationScopeMode" AS ENUM ('all', 'selected', 'none');

-- CreateEnum
CREATE TYPE "AuditActorType" AS ENUM ('customer', 'staff', 'system', 'anonymous');

-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('success', 'denied', 'failed');

-- AlterTable
ALTER TABLE "system_metadata" ALTER COLUMN "id" DROP DEFAULT;

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "first_name" VARCHAR(80) NOT NULL,
    "last_name" VARCHAR(80) NOT NULL,
    "normalized_email" VARCHAR(254),
    "normalized_phone" VARCHAR(24),
    "email_verified_at" TIMESTAMPTZ(6),
    "phone_verified_at" TIMESTAMPTZ(6),
    "status" "CustomerAccountStatus" NOT NULL DEFAULT 'pending_verification',
    "marketing_consent" BOOLEAN NOT NULL DEFAULT false,
    "marketing_preferences" JSONB NOT NULL DEFAULT '{"releases":false,"offers":false,"collections":false,"news":false}',
    "accepted_terms_version" VARCHAR(32) NOT NULL DEFAULT '1.0',
    "accepted_privacy_version" VARCHAR(32) NOT NULL DEFAULT '1.0',
    "accepted_policies_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_credentials" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "password_hash" TEXT NOT NULL,
    "algorithm" VARCHAR(32) NOT NULL DEFAULT 'argon2id',
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "password_updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_addresses" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "recipient" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(24) NOT NULL,
    "region" VARCHAR(32) NOT NULL,
    "district" VARCHAR(32) NOT NULL,
    "ward" VARCHAR(32) NOT NULL DEFAULT '',
    "street" VARCHAR(200) NOT NULL,
    "building" VARCHAR(160) NOT NULL DEFAULT '',
    "landmark" VARCHAR(160) NOT NULL DEFAULT '',
    "instructions" VARCHAR(400) NOT NULL DEFAULT '',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_sessions" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "token_digest" VARCHAR(64) NOT NULL,
    "csrf_secret" VARCHAR(64) NOT NULL,
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "device_label" VARCHAR(160) NOT NULL DEFAULT 'Web browser',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_activity_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idle_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "absolute_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "revocation_reason" VARCHAR(120),

    CONSTRAINT "customer_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_verification_challenges" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "purpose" "VerificationPurpose" NOT NULL,
    "channel" "VerificationChannel" NOT NULL,
    "destination" VARCHAR(254) NOT NULL,
    "masked_destination" VARCHAR(120) NOT NULL,
    "code_hmac" VARCHAR(64) NOT NULL,
    "binding_digest" VARCHAR(64) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 5,
    "resend_available_at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "invalidated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_verification_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_password_reset_tokens" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "channel" "VerificationChannel" NOT NULL,
    "token_digest" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "invalidated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" VARCHAR(80) NOT NULL,
    "module" VARCHAR(40) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "action" VARCHAR(24) NOT NULL,
    "depends_on" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sensitive" BOOLEAN NOT NULL DEFAULT false,
    "sensitive_consequence" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500) NOT NULL DEFAULT '',
    "kind" "RoleKind" NOT NULL DEFAULT 'custom',
    "is_protected" BOOLEAN NOT NULL DEFAULT false,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "default_location_scope" "LocationScopeMode" NOT NULL DEFAULT 'selected',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" VARCHAR(80) NOT NULL,
    "permission_id" VARCHAR(80) NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "staff_members" (
    "id" UUID NOT NULL,
    "first_name" VARCHAR(80) NOT NULL,
    "last_name" VARCHAR(80) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "normalized_email" VARCHAR(254) NOT NULL,
    "normalized_phone" VARCHAR(24),
    "job_title" VARCHAR(120) NOT NULL DEFAULT '',
    "department" VARCHAR(80) NOT NULL DEFAULT 'Operations',
    "status" "StaffAccountStatus" NOT NULL DEFAULT 'active',
    "is_owner" BOOLEAN NOT NULL DEFAULT false,
    "mfa_enrolled" BOOLEAN NOT NULL DEFAULT false,
    "mfa_enrolled_at" TIMESTAMPTZ(6),
    "location_scope_mode" "LocationScopeMode" NOT NULL DEFAULT 'selected',
    "primary_location_code" VARCHAR(80) NOT NULL DEFAULT 'dev-main',
    "preferences" JSONB NOT NULL DEFAULT '{"language":"en","timezone":"Africa/Dar_es_Salaam","dateFormat":"DD/MM/YYYY","defaultAnalyticsPreset":"30d","tableDensity":"comfortable"}',
    "muted_notification_events" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "last_login_at" TIMESTAMPTZ(6),
    "last_active_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_credentials" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "password_hash" TEXT NOT NULL,
    "algorithm" VARCHAR(32) NOT NULL DEFAULT 'argon2id',
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "password_updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_role_assignments" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "role_id" VARCHAR(80) NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "assigned_by_staff_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_role_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_location_scopes" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "location_code" VARCHAR(80) NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_location_scopes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_invitations" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(40) NOT NULL,
    "first_name" VARCHAR(80) NOT NULL,
    "last_name" VARCHAR(80) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "normalized_email" VARCHAR(254) NOT NULL,
    "normalized_phone" VARCHAR(24),
    "job_title" VARCHAR(120) NOT NULL DEFAULT '',
    "department" VARCHAR(80) NOT NULL DEFAULT 'Operations',
    "role_id" VARCHAR(80) NOT NULL,
    "location_scope_mode" "LocationScopeMode" NOT NULL DEFAULT 'selected',
    "assigned_location_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "primary_location_code" VARCHAR(80) NOT NULL DEFAULT 'dev-main',
    "message" VARCHAR(500) NOT NULL DEFAULT '',
    "token_digest" VARCHAR(64) NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'pending',
    "delivery_status" VARCHAR(40) NOT NULL DEFAULT 'provider_unconfigured',
    "resend_available_at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "revocation_reason" VARCHAR(200),
    "invited_by_staff_id" UUID,
    "accepted_staff_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_mfa_credentials" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "encrypted_secret" TEXT NOT NULL,
    "issuer" VARCHAR(80) NOT NULL DEFAULT 'JerseyTZ Admin',
    "account_name" VARCHAR(254) NOT NULL,
    "verified_at" TIMESTAMPTZ(6),
    "last_used_timestep" BIGINT,
    "failed_challenge_count" INTEGER NOT NULL DEFAULT 0,
    "challenge_locked_until" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_mfa_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_recovery_codes" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "code_digest" VARCHAR(64) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_recovery_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_sessions" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "audience" "SessionAudience" NOT NULL DEFAULT 'staff_preauth',
    "preauth_purpose" VARCHAR(40),
    "token_digest" VARCHAR(64) NOT NULL,
    "csrf_secret" VARCHAR(64) NOT NULL,
    "mfa_verified_at" TIMESTAMPTZ(6),
    "last_authenticated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "device_label" VARCHAR(160) NOT NULL DEFAULT 'Web browser',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_activity_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idle_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "absolute_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "revocation_reason" VARCHAR(120),

    CONSTRAINT "staff_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_audit_events" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(48) NOT NULL,
    "event_type" VARCHAR(80) NOT NULL,
    "category" VARCHAR(40) NOT NULL DEFAULT 'security',
    "actor_type" "AuditActorType" NOT NULL,
    "actor_staff_id" UUID,
    "actor_customer_id" UUID,
    "actor_label" VARCHAR(160) NOT NULL DEFAULT 'Anonymous',
    "actor_role_label" VARCHAR(120) NOT NULL DEFAULT '',
    "target_type" VARCHAR(80) NOT NULL,
    "target_id" VARCHAR(120) NOT NULL DEFAULT '',
    "target_label" VARCHAR(200) NOT NULL DEFAULT '',
    "description" VARCHAR(500) NOT NULL DEFAULT '',
    "outcome" "AuditOutcome" NOT NULL,
    "reason" VARCHAR(500) NOT NULL DEFAULT '',
    "request_id" VARCHAR(128),
    "ip_address" VARCHAR(64),
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_notification_outbox" (
    "id" UUID NOT NULL,
    "channel" "VerificationChannel" NOT NULL,
    "template" VARCHAR(60) NOT NULL,
    "recipient_masked" VARCHAR(160) NOT NULL,
    "status" VARCHAR(40) NOT NULL,
    "provider_message" VARCHAR(300) NOT NULL DEFAULT '',
    "request_id" VARCHAR(128),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_notification_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_security_policies" (
    "id" VARCHAR(32) NOT NULL DEFAULT 'default',
    "session_duration_hours" INTEGER NOT NULL DEFAULT 12,
    "idle_timeout_minutes" INTEGER NOT NULL DEFAULT 60,
    "password_min_length" INTEGER NOT NULL DEFAULT 15,
    "mfa_policy" VARCHAR(32) NOT NULL DEFAULT 'all-staff',
    "max_login_attempts" INTEGER NOT NULL DEFAULT 5,
    "lockout_minutes" INTEGER NOT NULL DEFAULT 15,
    "invitation_expiry_hours" INTEGER NOT NULL DEFAULT 72,
    "require_reauth_for_sensitive_actions" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "store_security_policies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customers_normalized_email_key" ON "customers"("normalized_email");

-- CreateIndex
CREATE UNIQUE INDEX "customers_normalized_phone_key" ON "customers"("normalized_phone");

-- CreateIndex
CREATE INDEX "customers_status_created_at_idx" ON "customers"("status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "customer_credentials_customer_id_key" ON "customer_credentials"("customer_id");

-- CreateIndex
CREATE INDEX "customer_addresses_customer_id_is_default_idx" ON "customer_addresses"("customer_id", "is_default");

-- CreateIndex
CREATE UNIQUE INDEX "customer_sessions_token_digest_key" ON "customer_sessions"("token_digest");

-- CreateIndex
CREATE INDEX "customer_sessions_customer_id_revoked_at_idle_expires_at_idx" ON "customer_sessions"("customer_id", "revoked_at", "idle_expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "customer_verification_challenges_binding_digest_key" ON "customer_verification_challenges"("binding_digest");

-- CreateIndex
CREATE INDEX "customer_verification_challenges_customer_id_purpose_consum_idx" ON "customer_verification_challenges"("customer_id", "purpose", "consumed_at");

-- CreateIndex
CREATE UNIQUE INDEX "customer_password_reset_tokens_token_digest_key" ON "customer_password_reset_tokens"("token_digest");

-- CreateIndex
CREATE INDEX "customer_password_reset_tokens_customer_id_consumed_at_idx" ON "customer_password_reset_tokens"("customer_id", "consumed_at");

-- CreateIndex
CREATE INDEX "permissions_module_idx" ON "permissions"("module");

-- CreateIndex
CREATE UNIQUE INDEX "roles_slug_key" ON "roles"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE INDEX "roles_is_archived_kind_idx" ON "roles"("is_archived", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "staff_members_normalized_email_key" ON "staff_members"("normalized_email");

-- CreateIndex
CREATE UNIQUE INDEX "staff_members_normalized_phone_key" ON "staff_members"("normalized_phone");

-- CreateIndex
CREATE INDEX "staff_members_status_is_owner_idx" ON "staff_members"("status", "is_owner");

-- CreateIndex
CREATE INDEX "staff_members_department_idx" ON "staff_members"("department");

-- CreateIndex
CREATE UNIQUE INDEX "staff_credentials_staff_id_key" ON "staff_credentials"("staff_id");

-- CreateIndex
CREATE INDEX "staff_role_assignments_role_id_idx" ON "staff_role_assignments"("role_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_role_assignments_staff_id_role_id_key" ON "staff_role_assignments"("staff_id", "role_id");

-- CreateIndex
CREATE INDEX "staff_location_scopes_location_code_idx" ON "staff_location_scopes"("location_code");

-- CreateIndex
CREATE UNIQUE INDEX "staff_location_scopes_staff_id_location_code_key" ON "staff_location_scopes"("staff_id", "location_code");

-- CreateIndex
CREATE UNIQUE INDEX "staff_invitations_reference_key" ON "staff_invitations"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "staff_invitations_token_digest_key" ON "staff_invitations"("token_digest");

-- CreateIndex
CREATE INDEX "staff_invitations_normalized_email_status_idx" ON "staff_invitations"("normalized_email", "status");

-- CreateIndex
CREATE INDEX "staff_invitations_status_expires_at_idx" ON "staff_invitations"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "staff_mfa_credentials_staff_id_key" ON "staff_mfa_credentials"("staff_id");

-- CreateIndex
CREATE INDEX "staff_recovery_codes_staff_id_used_at_idx" ON "staff_recovery_codes"("staff_id", "used_at");

-- CreateIndex
CREATE UNIQUE INDEX "staff_recovery_codes_staff_id_code_digest_key" ON "staff_recovery_codes"("staff_id", "code_digest");

-- CreateIndex
CREATE UNIQUE INDEX "staff_sessions_token_digest_key" ON "staff_sessions"("token_digest");

-- CreateIndex
CREATE INDEX "staff_sessions_staff_id_audience_revoked_at_idx" ON "staff_sessions"("staff_id", "audience", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "security_audit_events_reference_key" ON "security_audit_events"("reference");

-- CreateIndex
CREATE INDEX "security_audit_events_created_at_idx" ON "security_audit_events"("created_at" DESC);

-- CreateIndex
CREATE INDEX "security_audit_events_event_type_created_at_idx" ON "security_audit_events"("event_type", "created_at" DESC);

-- CreateIndex
CREATE INDEX "security_audit_events_actor_staff_id_created_at_idx" ON "security_audit_events"("actor_staff_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "security_audit_events_actor_customer_id_created_at_idx" ON "security_audit_events"("actor_customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "security_audit_events_outcome_created_at_idx" ON "security_audit_events"("outcome", "created_at" DESC);

-- CreateIndex
CREATE INDEX "auth_notification_outbox_created_at_idx" ON "auth_notification_outbox"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "customer_credentials" ADD CONSTRAINT "customer_credentials_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_verification_challenges" ADD CONSTRAINT "customer_verification_challenges_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_password_reset_tokens" ADD CONSTRAINT "customer_password_reset_tokens_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_credentials" ADD CONSTRAINT "staff_credentials_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_role_assignments" ADD CONSTRAINT "staff_role_assignments_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_role_assignments" ADD CONSTRAINT "staff_role_assignments_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_role_assignments" ADD CONSTRAINT "staff_role_assignments_assigned_by_staff_id_fkey" FOREIGN KEY ("assigned_by_staff_id") REFERENCES "staff_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_location_scopes" ADD CONSTRAINT "staff_location_scopes_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_invited_by_staff_id_fkey" FOREIGN KEY ("invited_by_staff_id") REFERENCES "staff_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_accepted_staff_id_fkey" FOREIGN KEY ("accepted_staff_id") REFERENCES "staff_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_mfa_credentials" ADD CONSTRAINT "staff_mfa_credentials_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_recovery_codes" ADD CONSTRAINT "staff_recovery_codes_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_sessions" ADD CONSTRAINT "staff_sessions_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_audit_events" ADD CONSTRAINT "security_audit_events_actor_staff_id_fkey" FOREIGN KEY ("actor_staff_id") REFERENCES "staff_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_audit_events" ADD CONSTRAINT "security_audit_events_actor_customer_id_fkey" FOREIGN KEY ("actor_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Enforce at least one normalized login identifier on every customer account
ALTER TABLE "customers"
  ADD CONSTRAINT "customers_require_login_identifier_chk"
  CHECK ("normalized_email" IS NOT NULL OR "normalized_phone" IS NOT NULL);

-- Enforce at most one active pending invitation per normalized email
CREATE UNIQUE INDEX "staff_invitations_unique_pending_email_idx"
  ON "staff_invitations"("normalized_email")
  WHERE ("status" = 'pending');
