-- Store pack size separately from the numeric stock count.
ALTER TABLE "products" ADD COLUMN "pack_size" TEXT;
