-- CreateTable
CREATE TABLE "refund_requests" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "booking_id" UUID,
    "order_id" UUID,
    "customer_id" UUID NOT NULL,
    "payment_id" UUID,
    "mode" TEXT NOT NULL DEFAULT 'online',
    "amount" DECIMAL(10,2) NOT NULL,
    "amount_asked" DECIMAL(10,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reason" TEXT NOT NULL,
    "decided_by" UUID,
    "decided_by_name" TEXT,
    "decided_at" TIMESTAMP(3),
    "note" TEXT,
    "upi_ref" TEXT,
    "provider_refund_id" TEXT,
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "refund_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_fees" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "customer_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'owed',
    "applied_booking_id" UUID,
    "waived_by" TEXT,
    "waived_note" TEXT,
    "waived_at" TIMESTAMP(3),
    "partner_id" UUID,
    "partner_pay" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "partner_paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_fees_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "refund_requests_booking_id_key" ON "refund_requests"("booking_id");
CREATE INDEX "refund_requests_status_created_at_idx" ON "refund_requests"("status", "created_at");
CREATE INDEX "refund_requests_customer_id_idx" ON "refund_requests"("customer_id");
CREATE UNIQUE INDEX "customer_fees_booking_id_kind_key" ON "customer_fees"("booking_id", "kind");
CREATE INDEX "customer_fees_customer_id_status_idx" ON "customer_fees"("customer_id", "status");

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN "fees_amount" DECIMAL(10,2) NOT NULL DEFAULT 0;
