-- Every checkout a customer opened for a booking or order, so money paid on an earlier one still finds its booking.
ALTER TABLE "payments" ADD COLUMN "provider_order_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
UPDATE "payments" SET "provider_order_ids" = ARRAY["provider_payment_id"] WHERE "status" <> 'paid' AND "status" <> 'refunded' AND "provider_payment_id" IS NOT NULL;
CREATE INDEX "payments_provider_order_ids_idx" ON "payments" USING GIN ("provider_order_ids");

-- A payment that must go back by itself (paid twice, or paid after the booking was cancelled).
ALTER TABLE "refund_requests" ADD COLUMN "provider_payment_id" TEXT;
CREATE UNIQUE INDEX "refund_requests_provider_payment_id_key" ON "refund_requests"("provider_payment_id");

-- When a refresh token was exchanged for a new one: it stays usable for a minute after that.
ALTER TABLE "refresh_tokens" ADD COLUMN "rotated_at" TIMESTAMP(3);
