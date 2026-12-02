-- CreateEnum
CREATE TYPE "PrintingJobStatus" AS ENUM ('queued', 'in_production', 'inspection', 'rework', 'passed');

-- CreateEnum
CREATE TYPE "CommerceShipmentStatus" AS ENUM ('picking', 'packed', 'dispatched', 'delivered');

-- CreateEnum
CREATE TYPE "CommerceReturnStatus" AS ENUM ('requested', 'approved', 'rejected', 'received', 'inspected', 'closed');

-- AlterTable
ALTER TABLE "commerce_orders" ADD COLUMN     "payment_reference" VARCHAR(160);

-- AlterTable
ALTER TABLE "commerce_order_items" ADD COLUMN     "shipment_id" UUID;

-- CreateTable
CREATE TABLE "jersey_printing_jobs" (
    "id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "status" "PrintingJobStatus" NOT NULL DEFAULT 'queued',
    "assignee_id" UUID,
    "inspection" VARCHAR(500) NOT NULL DEFAULT '',
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "jersey_printing_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commerce_shipments" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "status" "CommerceShipmentStatus" NOT NULL DEFAULT 'picking',
    "carrier" VARCHAR(120),
    "tracking" VARCHAR(160),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "delivered_at" TIMESTAMPTZ(6),

    CONSTRAINT "commerce_shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commerce_returns" (
    "id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "status" "CommerceReturnStatus" NOT NULL DEFAULT 'requested',
    "reason" VARCHAR(500) NOT NULL,
    "inspection" VARCHAR(500),
    "restock" BOOLEAN,
    "refund_review_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commerce_returns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "jersey_printing_jobs_order_item_id_key" ON "jersey_printing_jobs"("order_item_id");

-- CreateIndex
CREATE INDEX "jersey_printing_jobs_status_updated_at_idx" ON "jersey_printing_jobs"("status", "updated_at");

-- CreateIndex
CREATE INDEX "commerce_shipments_order_id_status_idx" ON "commerce_shipments"("order_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "commerce_returns_order_item_id_key" ON "commerce_returns"("order_item_id");

-- CreateIndex
CREATE INDEX "commerce_returns_status_created_at_idx" ON "commerce_returns"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "commerce_orders_payment_reference_key" ON "commerce_orders"("payment_reference");

-- AddForeignKey
ALTER TABLE "commerce_order_items" ADD CONSTRAINT "commerce_order_items_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "commerce_shipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jersey_printing_jobs" ADD CONSTRAINT "jersey_printing_jobs_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "commerce_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commerce_shipments" ADD CONSTRAINT "commerce_shipments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commerce_returns" ADD CONSTRAINT "commerce_returns_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "commerce_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE TABLE "commerce_draft_orders" (
  "id" UUID PRIMARY KEY, "cart_id" UUID NOT NULL UNIQUE REFERENCES "shopping_carts"("id") ON DELETE RESTRICT,
  "owner_staff_id" UUID NOT NULL REFERENCES "staff_members"("id") ON DELETE RESTRICT,
  "customer_id" UUID REFERENCES "customers"("id") ON DELETE RESTRICT, "source" VARCHAR(32) NOT NULL,
  "contact" JSONB NOT NULL, "selection" JSONB NOT NULL,
  "order_id" UUID UNIQUE REFERENCES "commerce_orders"("id") ON DELETE RESTRICT,
  "archived_at" TIMESTAMPTZ(6), "updated_at" TIMESTAMPTZ(6) NOT NULL
);
CREATE INDEX "commerce_draft_orders_owner_staff_id_archived_at_updated_at_idx"
  ON "commerce_draft_orders" ("owner_staff_id", "archived_at", "updated_at");

ALTER TABLE "commerce_shipments" ADD COLUMN "picked_at" TIMESTAMPTZ(6), ADD COLUMN "exception_note" VARCHAR(500);
ALTER TABLE "commerce_returns" ADD COLUMN "disposition" VARCHAR(32);
