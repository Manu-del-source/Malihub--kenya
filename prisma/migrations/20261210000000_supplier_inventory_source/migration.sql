-- Supplier-based inventory management.
--
-- Backward compatible and additive only:
--   * every existing product keeps its exact `quantity` untouched;
--   * the new `inventory_source` column defaults existing rows to OWN_STOCK,
--     so pre-existing listings behave exactly as before;
--   * `stock_availability` / `stock_confirmed_at` are nullable and stay NULL
--     for own-stock listings;
--   * no order, payment, settlement, or payout row is modified.

CREATE TYPE "InventorySource" AS ENUM ('OWN_STOCK', 'SUPPLIER_STOCK');
CREATE TYPE "ListingAvailability" AS ENUM ('IN_STOCK', 'LIMITED_STOCK', 'AVAILABLE_ON_ORDER', 'OUT_OF_STOCK');
CREATE TYPE "StockConfirmationStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED');

-- Notification vocabulary for the buyer→seller availability confirmation flow.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'STOCK_CONFIRMATION';

ALTER TABLE "products"
  ADD COLUMN "inventory_source" "InventorySource" NOT NULL DEFAULT 'OWN_STOCK',
  ADD COLUMN "stock_availability" "ListingAvailability",
  ADD COLUMN "stock_confirmed_at" TIMESTAMP(3);

-- Private seller-entered sourcing details. Its own table (1:1 with products)
-- so buyer-facing queries can never leak supplier contacts or purchase prices
-- by omitting a select — the relation is simply never included.
CREATE TABLE "listing_supplier_details" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "product_id" UUID NOT NULL,
  "supplier_name" TEXT,
  "supplier_contact" TEXT,
  "supplier_reference_code" TEXT,
  "purchase_price_cents" INTEGER,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'KES',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "listing_supplier_details_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "listing_supplier_details_product_id_key"
  ON "listing_supplier_details"("product_id");

ALTER TABLE "listing_supplier_details"
  ADD CONSTRAINT "listing_supplier_details_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Buyer requests for a seller availability confirmation before payment.
CREATE TABLE "stock_confirmation_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "product_id" UUID NOT NULL,
  "buyer_id" UUID NOT NULL,
  "status" "StockConfirmationStatus" NOT NULL DEFAULT 'PENDING',
  "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_at" TIMESTAMP(3),

  CONSTRAINT "stock_confirmation_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "stock_confirmation_requests_product_id_status_idx"
  ON "stock_confirmation_requests"("product_id", "status");
CREATE INDEX "stock_confirmation_requests_buyer_id_status_idx"
  ON "stock_confirmation_requests"("buyer_id", "status");

ALTER TABLE "stock_confirmation_requests"
  ADD CONSTRAINT "stock_confirmation_requests_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "stock_confirmation_requests"
  ADD CONSTRAINT "stock_confirmation_requests_buyer_id_fkey"
  FOREIGN KEY ("buyer_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
