-- CreateEnum
CREATE TYPE "CatalogueEntityStatus" AS ENUM ('draft', 'active', 'archived');

-- CreateEnum
CREATE TYPE "TeamType" AS ENUM ('club', 'national');

-- CreateEnum
CREATE TYPE "CompetitionType" AS ENUM ('domestic_league', 'continental', 'international', 'cup', 'other');

-- CreateEnum
CREATE TYPE "CollectionType" AS ENUM ('manual', 'automated');

-- CreateEnum
CREATE TYPE "CollectionRuleMatchMode" AS ENUM ('all', 'any');

-- CreateEnum
CREATE TYPE "MediaProcessingStatus" AS ENUM ('pending', 'processing', 'ready', 'failed', 'archived');

-- CreateEnum
CREATE TYPE "MediaUploadStatus" AS ENUM ('pending', 'completed', 'expired', 'rejected');

-- CreateEnum
CREATE TYPE "InventoryLocationType" AS ENUM ('warehouse', 'retail', 'fulfillment', 'pickup', 'personalization', 'storage');

-- CreateEnum
CREATE TYPE "InventoryAdjustmentStatus" AS ENUM ('draft', 'posted', 'reversed');

-- CreateEnum
CREATE TYPE "InventoryTransferStatus" AS ENUM ('draft', 'ready', 'in_transit', 'partially_received', 'received', 'cancelled');

-- CreateEnum
CREATE TYPE "StockCountLifecycleStatus" AS ENUM ('draft', 'in_progress', 'ready_for_review', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "InventoryReservationLifecycleStatus" AS ENUM ('active', 'released', 'expired', 'consumed');

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "storage_provider" VARCHAR(32) NOT NULL,
    "storage_key" VARCHAR(500) NOT NULL,
    "public_path" VARCHAR(500) NOT NULL DEFAULT '',
    "original_filename" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "sha256_checksum" VARCHAR(64) NOT NULL DEFAULT '',
    "alt_text" VARCHAR(300) NOT NULL DEFAULT '',
    "category" VARCHAR(60) NOT NULL DEFAULT 'products',
    "status" "MediaProcessingStatus" NOT NULL DEFAULT 'pending',
    "processing_error" VARCHAR(500),
    "variants_json" JSONB NOT NULL DEFAULT '{}',
    "created_by_staff_id" UUID,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_uploads" (
    "id" UUID NOT NULL,
    "storage_provider" VARCHAR(32) NOT NULL,
    "storage_key" VARCHAR(500) NOT NULL,
    "original_filename" VARCHAR(255) NOT NULL,
    "declared_mime_type" VARCHAR(80) NOT NULL,
    "declared_byte_size" INTEGER NOT NULL,
    "category" VARCHAR(60) NOT NULL DEFAULT 'products',
    "alt_text" VARCHAR(300) NOT NULL DEFAULT '',
    "token_digest" VARCHAR(64) NOT NULL,
    "status" "MediaUploadStatus" NOT NULL DEFAULT 'pending',
    "rejection_reason" VARCHAR(500),
    "media_asset_id" UUID,
    "initiated_by_staff_id" UUID,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "media_uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leagues" (
    "id" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "country" VARCHAR(120) NOT NULL DEFAULT '',
    "competition_type" "CompetitionType" NOT NULL DEFAULT 'domestic_league',
    "description" TEXT NOT NULL DEFAULT '',
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "status" "CatalogueEntityStatus" NOT NULL DEFAULT 'active',
    "logo_media_id" UUID,
    "logo_key" VARCHAR(500),
    "logo_alt" VARCHAR(300) NOT NULL DEFAULT '',
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "leagues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brands" (
    "id" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "website" VARCHAR(300) NOT NULL DEFAULT '',
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "status" "CatalogueEntityStatus" NOT NULL DEFAULT 'active',
    "logo_media_id" UUID,
    "logo_key" VARCHAR(500),
    "logo_alt" VARCHAR(300) NOT NULL DEFAULT '',
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teams" (
    "id" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "short_name" VARCHAR(80) NOT NULL DEFAULT '',
    "type" "TeamType" NOT NULL DEFAULT 'club',
    "country" VARCHAR(120) NOT NULL DEFAULT '',
    "primary_league_id" VARCHAR(80),
    "primary_colour" VARCHAR(32) NOT NULL DEFAULT '',
    "secondary_colour" VARCHAR(32) NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "status" "CatalogueEntityStatus" NOT NULL DEFAULT 'active',
    "crest_media_id" UUID,
    "crest_key" VARCHAR(500),
    "crest_alt" VARCHAR(300) NOT NULL DEFAULT '',
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_leagues" (
    "team_id" VARCHAR(80) NOT NULL,
    "league_id" VARCHAR(80) NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_leagues_pkey" PRIMARY KEY ("team_id","league_id")
);

-- CreateTable
CREATE TABLE "seasons" (
    "id" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "label" VARCHAR(40) NOT NULL,
    "is_retro" BOOLEAN NOT NULL DEFAULT false,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "seasons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "short_description" VARCHAR(500) NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "product_type" VARCHAR(80) NOT NULL DEFAULT 'Football jersey',
    "category" VARCHAR(32) NOT NULL,
    "jersey_type" VARCHAR(32) NOT NULL DEFAULT 'home',
    "edition" VARCHAR(120) NOT NULL DEFAULT 'Home jersey',
    "season_label" VARCHAR(40) NOT NULL,
    "season_id" VARCHAR(80),
    "team_id" VARCHAR(80),
    "brand_id" VARCHAR(80),
    "country" VARCHAR(120) NOT NULL DEFAULT '',
    "fit" VARCHAR(120) NOT NULL DEFAULT '',
    "material" VARCHAR(240) NOT NULL DEFAULT '',
    "care" VARCHAR(300) NOT NULL DEFAULT '',
    "audience" VARCHAR(40) NOT NULL DEFAULT 'unisex',
    "currency" VARCHAR(8) NOT NULL DEFAULT 'TZS',
    "base_price_tzs" INTEGER NOT NULL,
    "compare_at_price_tzs" INTEGER,
    "cost_price_tzs" INTEGER,
    "status" "CatalogueEntityStatus" NOT NULL DEFAULT 'draft',
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "seo_title" VARCHAR(200) NOT NULL DEFAULT '',
    "seo_description" VARCHAR(500) NOT NULL DEFAULT '',
    "published_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_slug_redirects" (
    "slug" VARCHAR(120) NOT NULL,
    "product_id" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_slug_redirects_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "product_media" (
    "id" UUID NOT NULL,
    "product_id" VARCHAR(80) NOT NULL,
    "media_asset_id" UUID,
    "media_key" VARCHAR(500) NOT NULL,
    "alt_text" VARCHAR(300) NOT NULL DEFAULT '',
    "view_type" VARCHAR(32) NOT NULL DEFAULT 'Front',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_variants" (
    "id" VARCHAR(80) NOT NULL,
    "product_id" VARCHAR(80) NOT NULL,
    "sku" VARCHAR(80) NOT NULL,
    "size" VARCHAR(16) NOT NULL,
    "edition_code" VARCHAR(60) NOT NULL DEFAULT 'default',
    "barcode" VARCHAR(80) NOT NULL DEFAULT '',
    "price_override_tzs" INTEGER,
    "compare_at_price_override_tzs" INTEGER,
    "cost_override_tzs" INTEGER,
    "weight_grams" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "tracked" BOOLEAN NOT NULL DEFAULT false,
    "low_stock_threshold" INTEGER,
    "reorder_quantity" INTEGER NOT NULL DEFAULT 10,
    "stock_policy" VARCHAR(24) NOT NULL DEFAULT 'deny',
    "personalization_eligible" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_personalization_configs" (
    "product_id" VARCHAR(80) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "allow_name" BOOLEAN NOT NULL DEFAULT true,
    "allow_number" BOOLEAN NOT NULL DEFAULT true,
    "surcharge_tzs" INTEGER NOT NULL DEFAULT 5000,
    "max_name_length" INTEGER NOT NULL DEFAULT 14,
    "min_number" INTEGER NOT NULL DEFAULT 0,
    "max_number" INTEGER NOT NULL DEFAULT 99,
    "allowed_characters" VARCHAR(120) NOT NULL DEFAULT 'latin-extended',
    "instructions" VARCHAR(500) NOT NULL DEFAULT '',
    "style_config" JSONB NOT NULL DEFAULT '{}',
    "players_json" JSONB NOT NULL DEFAULT '[]',
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_personalization_configs_pkey" PRIMARY KEY ("product_id")
);

-- CreateTable
CREATE TABLE "collections" (
    "id" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "type" "CollectionType" NOT NULL DEFAULT 'manual',
    "match_mode" "CollectionRuleMatchMode" NOT NULL DEFAULT 'all',
    "status" "CatalogueEntityStatus" NOT NULL DEFAULT 'draft',
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "coming_soon" BOOLEAN NOT NULL DEFAULT false,
    "landing_path" VARCHAR(200),
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "cover_media_id" UUID,
    "cover_key" VARCHAR(500),
    "cover_alt" VARCHAR(300) NOT NULL DEFAULT '',
    "seo_title" VARCHAR(200) NOT NULL DEFAULT '',
    "seo_description" VARCHAR(500) NOT NULL DEFAULT '',
    "published_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collection_products" (
    "collection_id" VARCHAR(80) NOT NULL,
    "product_id" VARCHAR(80) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collection_products_pkey" PRIMARY KEY ("collection_id","product_id")
);

-- CreateTable
CREATE TABLE "collection_rules" (
    "id" UUID NOT NULL,
    "collection_id" VARCHAR(80) NOT NULL,
    "field" VARCHAR(40) NOT NULL,
    "operator" VARCHAR(24) NOT NULL,
    "value" VARCHAR(160) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "collection_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_locations" (
    "id" VARCHAR(80) NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "type" "InventoryLocationType" NOT NULL DEFAULT 'warehouse',
    "region" VARCHAR(80) NOT NULL DEFAULT '',
    "district" VARCHAR(80) NOT NULL DEFAULT '',
    "ward" VARCHAR(80) NOT NULL DEFAULT '',
    "street" VARCHAR(240) NOT NULL DEFAULT '',
    "contact" VARCHAR(200) NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,
    "fulfillment_eligible" BOOLEAN NOT NULL DEFAULT true,
    "pickup_eligible" BOOLEAN NOT NULL DEFAULT false,
    "notes" VARCHAR(500) NOT NULL DEFAULT '',
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_store_policies" (
    "id" VARCHAR(32) NOT NULL DEFAULT 'default',
    "default_tracking" BOOLEAN NOT NULL DEFAULT false,
    "default_low_stock_threshold" INTEGER NOT NULL DEFAULT 4,
    "default_reorder_quantity" INTEGER NOT NULL DEFAULT 10,
    "default_location_id" VARCHAR(80) NOT NULL DEFAULT 'dev-main',
    "out_of_stock_behavior" VARCHAR(32) NOT NULL DEFAULT 'show-disabled',
    "unverified_behavior" VARCHAR(32) NOT NULL DEFAULT 'require-initialization',
    "show_incoming" BOOLEAN NOT NULL DEFAULT true,
    "show_unavailable" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_store_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_balances" (
    "id" UUID NOT NULL,
    "variant_id" VARCHAR(80) NOT NULL,
    "location_id" VARCHAR(80) NOT NULL,
    "on_hand" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "unavailable" INTEGER NOT NULL DEFAULT 0,
    "incoming" INTEGER NOT NULL DEFAULT 0,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "low_stock_threshold_override" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(48) NOT NULL,
    "idempotency_key" VARCHAR(128),
    "variant_id" VARCHAR(80) NOT NULL,
    "location_id" VARCHAR(80) NOT NULL,
    "movement_type" VARCHAR(40) NOT NULL,
    "delta" INTEGER NOT NULL,
    "previous_on_hand" INTEGER NOT NULL,
    "new_on_hand" INTEGER NOT NULL,
    "previous_reserved" INTEGER NOT NULL DEFAULT 0,
    "new_reserved" INTEGER NOT NULL DEFAULT 0,
    "previous_unavailable" INTEGER NOT NULL DEFAULT 0,
    "new_unavailable" INTEGER NOT NULL DEFAULT 0,
    "previous_available" INTEGER NOT NULL,
    "new_available" INTEGER NOT NULL,
    "reason" VARCHAR(60) NOT NULL DEFAULT 'other',
    "reference_type" VARCHAR(40) NOT NULL DEFAULT 'manual',
    "reference_id" VARCHAR(120) NOT NULL DEFAULT '',
    "external_ref" VARCHAR(120) NOT NULL DEFAULT '',
    "notes" VARCHAR(500) NOT NULL DEFAULT '',
    "actor_staff_id" UUID,
    "actor_label" VARCHAR(160) NOT NULL DEFAULT 'System',
    "request_id" VARCHAR(128),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_adjustments" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(48) NOT NULL,
    "idempotency_key" VARCHAR(128),
    "location_id" VARCHAR(80) NOT NULL,
    "status" "InventoryAdjustmentStatus" NOT NULL DEFAULT 'draft',
    "reason" VARCHAR(60) NOT NULL DEFAULT 'correction',
    "external_ref" VARCHAR(120) NOT NULL DEFAULT '',
    "notes" VARCHAR(500) NOT NULL DEFAULT '',
    "reversal_of_id" UUID,
    "created_by_staff_id" UUID,
    "created_by_label" VARCHAR(160) NOT NULL DEFAULT 'System',
    "posted_by_staff_id" UUID,
    "posted_by_label" VARCHAR(160),
    "posted_at" TIMESTAMPTZ(6),
    "reversed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_adjustment_items" (
    "id" UUID NOT NULL,
    "adjustment_id" UUID NOT NULL,
    "variant_id" VARCHAR(80) NOT NULL,
    "operation" VARCHAR(32) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "movement_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_adjustment_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_transfers" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(48) NOT NULL,
    "idempotency_key" VARCHAR(128),
    "source_location_id" VARCHAR(80) NOT NULL,
    "destination_location_id" VARCHAR(80) NOT NULL,
    "status" "InventoryTransferStatus" NOT NULL DEFAULT 'draft',
    "notes" VARCHAR(500) NOT NULL DEFAULT '',
    "created_by_staff_id" UUID,
    "created_by_label" VARCHAR(160) NOT NULL DEFAULT 'System',
    "dispatched_by_staff_id" UUID,
    "dispatched_by_label" VARCHAR(160),
    "received_by_staff_id" UUID,
    "received_by_label" VARCHAR(160),
    "dispatched_at" TIMESTAMPTZ(6),
    "received_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_transfer_items" (
    "id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "variant_id" VARCHAR(80) NOT NULL,
    "requested_qty" INTEGER NOT NULL,
    "dispatched_qty" INTEGER NOT NULL DEFAULT 0,
    "received_qty" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_transfer_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_counts" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(48) NOT NULL,
    "idempotency_key" VARCHAR(128),
    "location_id" VARCHAR(80) NOT NULL,
    "status" "StockCountLifecycleStatus" NOT NULL DEFAULT 'draft',
    "notes" VARCHAR(500) NOT NULL DEFAULT '',
    "created_by_staff_id" UUID,
    "created_by_label" VARCHAR(160) NOT NULL DEFAULT 'System',
    "completed_by_staff_id" UUID,
    "completed_by_label" VARCHAR(160),
    "completed_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "stock_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_count_items" (
    "id" UUID NOT NULL,
    "stock_count_id" UUID NOT NULL,
    "variant_id" VARCHAR(80) NOT NULL,
    "expected_on_hand" INTEGER NOT NULL,
    "snapshot_version" INTEGER NOT NULL DEFAULT 0,
    "counted_on_hand" INTEGER,
    "applied_delta" INTEGER,
    "notes" VARCHAR(300) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "stock_count_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_reservations" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(48) NOT NULL,
    "idempotency_key" VARCHAR(128),
    "purpose" VARCHAR(60) NOT NULL DEFAULT 'checkout_hold',
    "external_ref" VARCHAR(120) NOT NULL DEFAULT '',
    "status" "InventoryReservationLifecycleStatus" NOT NULL DEFAULT 'active',
    "expires_at" TIMESTAMPTZ(6),
    "released_at" TIMESTAMPTZ(6),
    "expired_at" TIMESTAMPTZ(6),
    "consumed_at" TIMESTAMPTZ(6),
    "release_reason" VARCHAR(200),
    "actor_staff_id" UUID,
    "actor_label" VARCHAR(160) NOT NULL DEFAULT 'System',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_reservation_items" (
    "id" UUID NOT NULL,
    "reservation_id" UUID NOT NULL,
    "variant_id" VARCHAR(80) NOT NULL,
    "location_id" VARCHAR(80) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_reservation_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_storage_key_key" ON "media_assets"("storage_key");

-- CreateIndex
CREATE INDEX "media_assets_status_category_created_at_idx" ON "media_assets"("status", "category", "created_at" DESC);

-- CreateIndex
CREATE INDEX "media_assets_sha256_checksum_idx" ON "media_assets"("sha256_checksum");

-- CreateIndex
CREATE UNIQUE INDEX "media_uploads_storage_key_key" ON "media_uploads"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "media_uploads_token_digest_key" ON "media_uploads"("token_digest");

-- CreateIndex
CREATE INDEX "media_uploads_status_expires_at_idx" ON "media_uploads"("status", "expires_at");

-- CreateIndex
CREATE INDEX "media_uploads_initiated_by_staff_id_created_at_idx" ON "media_uploads"("initiated_by_staff_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "leagues_slug_key" ON "leagues"("slug");

-- CreateIndex
CREATE INDEX "leagues_status_display_order_idx" ON "leagues"("status", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "brands_slug_key" ON "brands"("slug");

-- CreateIndex
CREATE INDEX "brands_status_visible_display_order_idx" ON "brands"("status", "visible", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "teams_slug_key" ON "teams"("slug");

-- CreateIndex
CREATE INDEX "teams_status_type_idx" ON "teams"("status", "type");

-- CreateIndex
CREATE INDEX "teams_primary_league_id_idx" ON "teams"("primary_league_id");

-- CreateIndex
CREATE INDEX "team_leagues_league_id_idx" ON "team_leagues"("league_id");

-- CreateIndex
CREATE UNIQUE INDEX "seasons_slug_key" ON "seasons"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "seasons_label_key" ON "seasons"("label");

-- CreateIndex
CREATE INDEX "seasons_active_display_order_idx" ON "seasons"("active", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "products_slug_key" ON "products"("slug");

-- CreateIndex
CREATE INDEX "products_status_visible_featured_idx" ON "products"("status", "visible", "featured");

-- CreateIndex
CREATE INDEX "products_team_id_idx" ON "products"("team_id");

-- CreateIndex
CREATE INDEX "products_brand_id_idx" ON "products"("brand_id");

-- CreateIndex
CREATE INDEX "products_category_status_idx" ON "products"("category", "status");

-- CreateIndex
CREATE INDEX "products_season_label_idx" ON "products"("season_label");

-- CreateIndex
CREATE INDEX "products_created_at_idx" ON "products"("created_at" DESC);

-- CreateIndex
CREATE INDEX "product_slug_redirects_product_id_idx" ON "product_slug_redirects"("product_id");

-- CreateIndex
CREATE INDEX "product_media_product_id_position_idx" ON "product_media"("product_id", "position");

-- CreateIndex
CREATE INDEX "product_media_media_asset_id_idx" ON "product_media"("media_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_sku_key" ON "product_variants"("sku");

-- CreateIndex
CREATE INDEX "product_variants_product_id_active_position_idx" ON "product_variants"("product_id", "active", "position");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_product_id_size_edition_code_key" ON "product_variants"("product_id", "size", "edition_code");

-- CreateIndex
CREATE UNIQUE INDEX "collections_slug_key" ON "collections"("slug");

-- CreateIndex
CREATE INDEX "collections_status_visible_display_order_idx" ON "collections"("status", "visible", "display_order");

-- CreateIndex
CREATE INDEX "collection_products_product_id_idx" ON "collection_products"("product_id");

-- CreateIndex
CREATE INDEX "collection_products_collection_id_position_idx" ON "collection_products"("collection_id", "position");

-- CreateIndex
CREATE INDEX "collection_rules_collection_id_position_idx" ON "collection_rules"("collection_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_locations_code_key" ON "inventory_locations"("code");

-- CreateIndex
CREATE INDEX "inventory_locations_active_is_default_idx" ON "inventory_locations"("active", "is_default");

-- CreateIndex
CREATE INDEX "inventory_balances_location_id_verified_idx" ON "inventory_balances"("location_id", "verified");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_balances_variant_id_location_id_key" ON "inventory_balances"("variant_id", "location_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_movements_reference_key" ON "inventory_movements"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_movements_idempotency_key_key" ON "inventory_movements"("idempotency_key");

-- CreateIndex
CREATE INDEX "inventory_movements_created_at_idx" ON "inventory_movements"("created_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_movements_variant_id_location_id_created_at_idx" ON "inventory_movements"("variant_id", "location_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_movements_location_id_created_at_idx" ON "inventory_movements"("location_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_movements_movement_type_created_at_idx" ON "inventory_movements"("movement_type", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "inventory_adjustments_reference_key" ON "inventory_adjustments"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_adjustments_idempotency_key_key" ON "inventory_adjustments"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_adjustments_reversal_of_id_key" ON "inventory_adjustments"("reversal_of_id");

-- CreateIndex
CREATE INDEX "inventory_adjustments_location_id_status_created_at_idx" ON "inventory_adjustments"("location_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_adjustment_items_adjustment_id_idx" ON "inventory_adjustment_items"("adjustment_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_transfers_reference_key" ON "inventory_transfers"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_transfers_idempotency_key_key" ON "inventory_transfers"("idempotency_key");

-- CreateIndex
CREATE INDEX "inventory_transfers_source_location_id_status_idx" ON "inventory_transfers"("source_location_id", "status");

-- CreateIndex
CREATE INDEX "inventory_transfers_destination_location_id_status_idx" ON "inventory_transfers"("destination_location_id", "status");

-- CreateIndex
CREATE INDEX "inventory_transfers_status_created_at_idx" ON "inventory_transfers"("status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "inventory_transfer_items_transfer_id_variant_id_key" ON "inventory_transfer_items"("transfer_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_counts_reference_key" ON "stock_counts"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "stock_counts_idempotency_key_key" ON "stock_counts"("idempotency_key");

-- CreateIndex
CREATE INDEX "stock_counts_location_id_status_created_at_idx" ON "stock_counts"("location_id", "status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "stock_count_items_stock_count_id_variant_id_key" ON "stock_count_items"("stock_count_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_reservations_reference_key" ON "inventory_reservations"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_reservations_idempotency_key_key" ON "inventory_reservations"("idempotency_key");

-- CreateIndex
CREATE INDEX "inventory_reservations_status_expires_at_idx" ON "inventory_reservations"("status", "expires_at");

-- CreateIndex
CREATE INDEX "inventory_reservations_external_ref_idx" ON "inventory_reservations"("external_ref");

-- CreateIndex
CREATE INDEX "inventory_reservation_items_variant_id_location_id_idx" ON "inventory_reservation_items"("variant_id", "location_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_reservation_items_reservation_id_variant_id_locat_key" ON "inventory_reservation_items"("reservation_id", "variant_id", "location_id");

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_created_by_staff_id_fkey" FOREIGN KEY ("created_by_staff_id") REFERENCES "staff_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_uploads" ADD CONSTRAINT "media_uploads_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_uploads" ADD CONSTRAINT "media_uploads_initiated_by_staff_id_fkey" FOREIGN KEY ("initiated_by_staff_id") REFERENCES "staff_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leagues" ADD CONSTRAINT "leagues_logo_media_id_fkey" FOREIGN KEY ("logo_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brands" ADD CONSTRAINT "brands_logo_media_id_fkey" FOREIGN KEY ("logo_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_primary_league_id_fkey" FOREIGN KEY ("primary_league_id") REFERENCES "leagues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_crest_media_id_fkey" FOREIGN KEY ("crest_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_leagues" ADD CONSTRAINT "team_leagues_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_leagues" ADD CONSTRAINT "team_leagues_league_id_fkey" FOREIGN KEY ("league_id") REFERENCES "leagues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "seasons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_slug_redirects" ADD CONSTRAINT "product_slug_redirects_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_personalization_configs" ADD CONSTRAINT "product_personalization_configs_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_cover_media_id_fkey" FOREIGN KEY ("cover_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_products" ADD CONSTRAINT "collection_products_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_products" ADD CONSTRAINT "collection_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_rules" ADD CONSTRAINT "collection_rules_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_actor_staff_id_fkey" FOREIGN KEY ("actor_staff_id") REFERENCES "staff_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_adjustment_items" ADD CONSTRAINT "inventory_adjustment_items_adjustment_id_fkey" FOREIGN KEY ("adjustment_id") REFERENCES "inventory_adjustments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_adjustment_items" ADD CONSTRAINT "inventory_adjustment_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transfers" ADD CONSTRAINT "inventory_transfers_source_location_id_fkey" FOREIGN KEY ("source_location_id") REFERENCES "inventory_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transfers" ADD CONSTRAINT "inventory_transfers_destination_location_id_fkey" FOREIGN KEY ("destination_location_id") REFERENCES "inventory_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transfer_items" ADD CONSTRAINT "inventory_transfer_items_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "inventory_transfers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transfer_items" ADD CONSTRAINT "inventory_transfer_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_stock_count_id_fkey" FOREIGN KEY ("stock_count_id") REFERENCES "stock_counts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservation_items" ADD CONSTRAINT "inventory_reservation_items_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "inventory_reservations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservation_items" ADD CONSTRAINT "inventory_reservation_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservation_items" ADD CONSTRAINT "inventory_reservation_items_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ============================================================================
-- PostgreSQL Extensions, CHECK Constraints & Search Indexes (Phase 12.3)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE "products"
  ADD CONSTRAINT "chk_products_commercial_pricing"
  CHECK (
    "base_price_tzs" >= 0
    AND ("compare_at_price_tzs" IS NULL OR "compare_at_price_tzs" > "base_price_tzs")
    AND ("cost_price_tzs" IS NULL OR "cost_price_tzs" >= 0)
  );

ALTER TABLE "product_variants"
  ADD CONSTRAINT "chk_product_variants_pricing_and_thresholds"
  CHECK (
    ("price_override_tzs" IS NULL OR "price_override_tzs" >= 0)
    AND ("compare_at_price_override_tzs" IS NULL OR "compare_at_price_override_tzs" >= 0)
    AND ("cost_override_tzs" IS NULL OR "cost_override_tzs" >= 0)
    AND ("low_stock_threshold" IS NULL OR "low_stock_threshold" >= 0)
    AND "reorder_quantity" >= 0
  );

ALTER TABLE "product_personalization_configs"
  ADD CONSTRAINT "chk_personalization_bounds"
  CHECK (
    "surcharge_tzs" >= 0
    AND "max_name_length" >= 1 AND "max_name_length" <= 24
    AND "min_number" >= 0 AND "max_number" >= "min_number" AND "max_number" <= 999
  );

ALTER TABLE "inventory_balances"
  ADD CONSTRAINT "chk_inventory_balances_non_negative_and_conserved"
  CHECK (
    "on_hand" >= 0
    AND "reserved" >= 0
    AND "unavailable" >= 0
    AND "incoming" >= 0
    AND ("reserved" + "unavailable") <= "on_hand"
  );

ALTER TABLE "inventory_transfers"
  ADD CONSTRAINT "chk_inventory_transfers_distinct_locations"
  CHECK ("source_location_id" <> "destination_location_id");

ALTER TABLE "inventory_transfer_items"
  ADD CONSTRAINT "chk_inventory_transfer_items_quantities"
  CHECK (
    "requested_qty" > 0
    AND "dispatched_qty" >= 0
    AND "received_qty" >= 0
    AND "received_qty" <= "dispatched_qty"
  );

ALTER TABLE "inventory_reservation_items"
  ADD CONSTRAINT "chk_inventory_reservation_items_positive_qty"
  CHECK ("quantity" > 0);

CREATE INDEX "products_search_fts_idx"
  ON "products"
  USING GIN (
    to_tsvector(
      'simple',
      coalesce("name", '') || ' ' ||
      coalesce("slug", '') || ' ' ||
      coalesce("season_label", '') || ' ' ||
      coalesce("edition", '') || ' ' ||
      coalesce("country", '')
    )
  );

CREATE INDEX "products_name_trgm_idx" ON "products" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "teams_name_trgm_idx" ON "teams" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "brands_name_trgm_idx" ON "brands" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "leagues_name_trgm_idx" ON "leagues" USING GIN ("name" gin_trgm_ops);
