-- Coupons can be limited to a customer's first grooming booking and to some packages.
ALTER TABLE "coupons" ADD COLUMN "first_booking_only" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "coupons" ADD COLUMN "wp_package_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];
