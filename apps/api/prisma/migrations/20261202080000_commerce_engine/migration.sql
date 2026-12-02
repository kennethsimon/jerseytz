-- CreateEnum
CREATE TYPE "CartStatus" AS ENUM ('active', 'merged', 'converted');

-- CreateEnum
CREATE TYPE "CommerceOrderStatus" AS ENUM ('pending_payment', 'confirmed', 'cancelled', 'expired');

-- CreateTable
CREATE TABLE "shopping_carts" (
    "id" UUID NOT NULL,
    "customer_id" UUID,
    "guest_digest" CHAR(64),
    "status" "CartStatus" NOT NULL DEFAULT 'active',
    "version" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "shopping_carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shopping_cart_items" (
    "id" UUID NOT NULL,
    "cart_id" UUID NOT NULL,
    "variant_id" VARCHAR(80) NOT NULL,
    "configuration" CHAR(64) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "printing" JSONB,
    "observed_price" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "shopping_cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_wishlist_items" (
    "customer_id" UUID NOT NULL,
    "product_id" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_wishlist_items_pkey" PRIMARY KEY ("customer_id","product_id")
);

-- CreateTable
CREATE TABLE "commerce_delivery_rates" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "region" VARCHAR(120) NOT NULL,
    "district" VARCHAR(120) NOT NULL DEFAULT '',
    "amount_tzs" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "commerce_delivery_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commerce_checkouts" (
    "id" UUID NOT NULL,
    "cart_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "cart_version" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "quote_expires_at" TIMESTAMPTZ(6),
    "quote_digest" CHAR(64),
    "destination" JSONB,
    "rate_id" UUID,
    "pickup_id" VARCHAR(80),

    CONSTRAINT "commerce_checkouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commerce_orders" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(48) NOT NULL,
    "checkout_id" UUID NOT NULL,
    "customer_id" UUID,
    "location_id" VARCHAR(80) NOT NULL,
    "status" "CommerceOrderStatus" NOT NULL DEFAULT 'pending_payment',
    "payment_state" VARCHAR(32) NOT NULL DEFAULT 'unpaid',
    "currency" CHAR(3) NOT NULL DEFAULT 'TZS',
    "subtotal_tzs" INTEGER NOT NULL,
    "printing_tzs" INTEGER NOT NULL,
    "delivery_tzs" INTEGER NOT NULL,
    "total_tzs" INTEGER NOT NULL,
    "delivery_method" VARCHAR(120) NOT NULL,
    "contact" JSONB NOT NULL,
    "destination" JSONB NOT NULL,
    "request_key" CHAR(64) NOT NULL,
    "request_digest" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "commerce_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commerce_order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "variant_id" VARCHAR(80) NOT NULL,
    "reservation_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "sku" VARCHAR(80) NOT NULL,
    "size" VARCHAR(16) NOT NULL,
    "edition" VARCHAR(120) NOT NULL,
    "image" VARCHAR(500),
    "quantity" INTEGER NOT NULL,
    "unit_price_tzs" INTEGER NOT NULL,
    "unit_printing_tzs" INTEGER NOT NULL,
    "printing" JSONB,

    CONSTRAINT "commerce_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commerce_order_events" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" VARCHAR(80) NOT NULL,
    "actor_id" UUID,
    "public" BOOLEAN NOT NULL DEFAULT true,
    "details" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commerce_order_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commerce_outbox_events" (
    "id" UUID NOT NULL,
    "aggregate_id" UUID NOT NULL,
    "kind" VARCHAR(80) NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispatched_at" TIMESTAMPTZ(6),

    CONSTRAINT "commerce_outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shopping_carts_status_expires_at_idx" ON "shopping_carts"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "shopping_cart_items_cart_id_variant_id_configuration_key" ON "shopping_cart_items"("cart_id", "variant_id", "configuration");

-- CreateIndex
CREATE INDEX "commerce_delivery_rates_region_district_active_idx" ON "commerce_delivery_rates"("region", "district", "active");

-- CreateIndex
CREATE UNIQUE INDEX "commerce_delivery_rates_region_district_name_key" ON "commerce_delivery_rates"("region", "district", "name");

-- CreateIndex
CREATE INDEX "commerce_checkouts_cart_id_idx" ON "commerce_checkouts"("cart_id");

-- CreateIndex
CREATE UNIQUE INDEX "commerce_orders_reference_key" ON "commerce_orders"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "commerce_orders_checkout_id_key" ON "commerce_orders"("checkout_id");

-- CreateIndex
CREATE INDEX "commerce_orders_customer_id_created_at_idx" ON "commerce_orders"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "commerce_orders_status_payment_state_expires_at_idx" ON "commerce_orders"("status", "payment_state", "expires_at");

-- CreateIndex
CREATE INDEX "commerce_orders_location_id_created_at_idx" ON "commerce_orders"("location_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "commerce_order_items_reservation_id_key" ON "commerce_order_items"("reservation_id");

-- CreateIndex
CREATE INDEX "commerce_order_items_order_id_idx" ON "commerce_order_items"("order_id");

-- CreateIndex
CREATE INDEX "commerce_order_events_order_id_created_at_idx" ON "commerce_order_events"("order_id", "created_at");

-- CreateIndex
CREATE INDEX "commerce_outbox_events_dispatched_at_created_at_idx" ON "commerce_outbox_events"("dispatched_at", "created_at");

-- AddForeignKey
ALTER TABLE "shopping_carts" ADD CONSTRAINT "shopping_carts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_cart_items" ADD CONSTRAINT "shopping_cart_items_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "shopping_carts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_cart_items" ADD CONSTRAINT "shopping_cart_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_wishlist_items" ADD CONSTRAINT "customer_wishlist_items_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_wishlist_items" ADD CONSTRAINT "customer_wishlist_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commerce_checkouts" ADD CONSTRAINT "commerce_checkouts_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "shopping_carts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commerce_orders" ADD CONSTRAINT "commerce_orders_checkout_id_fkey" FOREIGN KEY ("checkout_id") REFERENCES "commerce_checkouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commerce_orders" ADD CONSTRAINT "commerce_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commerce_orders" ADD CONSTRAINT "commerce_orders_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commerce_order_items" ADD CONSTRAINT "commerce_order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commerce_order_items" ADD CONSTRAINT "commerce_order_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commerce_order_items" ADD CONSTRAINT "commerce_order_items_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "inventory_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commerce_order_events" ADD CONSTRAINT "commerce_order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE UNIQUE INDEX "shopping_carts_active_customer_key"
  ON "shopping_carts" ("customer_id") WHERE "status" = 'active' AND "customer_id" IS NOT NULL;
CREATE UNIQUE INDEX "shopping_carts_active_guest_key"
  ON "shopping_carts" ("guest_digest") WHERE "status" = 'active' AND "guest_digest" IS NOT NULL;
ALTER TABLE "shopping_cart_items" ADD CONSTRAINT "shopping_cart_items_valid_amount"
  CHECK ("quantity" BETWEEN 1 AND 10 AND "observed_price" >= 0);
ALTER TABLE "commerce_delivery_rates" ADD CONSTRAINT "commerce_delivery_rates_amount"
  CHECK ("amount_tzs" >= 0);
ALTER TABLE "commerce_orders" ADD CONSTRAINT "commerce_orders_totals"
  CHECK ("currency" = 'TZS' AND "subtotal_tzs" >= 0 AND "printing_tzs" >= 0 AND "delivery_tzs" >= 0
    AND "total_tzs" = "subtotal_tzs" + "printing_tzs" + "delivery_tzs");
ALTER TABLE "commerce_order_items" ADD CONSTRAINT "commerce_order_items_valid_amount"
  CHECK ("quantity" BETWEEN 1 AND 10 AND "unit_price_tzs" >= 0 AND "unit_printing_tzs" >= 0);
