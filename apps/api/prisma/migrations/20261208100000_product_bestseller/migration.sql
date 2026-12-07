-- The store's "Bestseller" badge: the website's Featured star on a product, and how many it has sold there.
ALTER TABLE "products" ADD COLUMN "is_bestseller" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "products" ADD COLUMN "sales_count" INTEGER NOT NULL DEFAULT 0;
