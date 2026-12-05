-- Private local sourcing suppliers are excluded from the shared seller catalogue.
ALTER TABLE "suppliers" ADD COLUMN "is_private" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "suppliers_is_private_status_idx" ON "suppliers"("is_private", "status");
