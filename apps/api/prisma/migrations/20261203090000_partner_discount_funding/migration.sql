-- Partner discount: who pays for it, and the part that comes out of the partner's share.
ALTER TABLE "platform_settings" ADD COLUMN "partner_discount_partner_pct" DECIMAL(5,2) NOT NULL DEFAULT 100;
ALTER TABLE "partner_discounts" ADD COLUMN "partner_share_pct" DECIMAL(5,2) NOT NULL DEFAULT 100;
ALTER TABLE "bookings" ADD COLUMN "partner_funded_amount" DECIMAL(10,2) NOT NULL DEFAULT 0;
