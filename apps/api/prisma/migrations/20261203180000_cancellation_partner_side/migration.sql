-- Partner penalties go on the partner's commission account.
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'penalty';

-- Door steps, stopped jobs, the customer's choice after a withdrawal, and "nobody accepted" markers.
ALTER TABLE "bookings"
  ADD COLUMN "door_called_at" TIMESTAMP(3),
  ADD COLUMN "door_team_called_at" TIMESTAMP(3),
  ADD COLUMN "stop_kind" TEXT,
  ADD COLUMN "withdraw_choice" TEXT,
  ADD COLUMN "withdraw_choice_by" TIMESTAMP(3),
  ADD COLUMN "no_partner_warned_at" TIMESTAMP(3),
  ADD COLUMN "no_partner_call_flag_at" TIMESTAMP(3);

-- Every time a partner gave a job back.
CREATE TABLE "partner_withdrawals" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "partner_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "hours_before" DECIMAL(8,2),
    "penalty" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "how" TEXT NOT NULL DEFAULT 'in_app',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "partner_withdrawals_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "partner_withdrawals_partner_id_created_at_idx" ON "partner_withdrawals"("partner_id", "created_at");
CREATE INDEX "partner_withdrawals_booking_id_idx" ON "partner_withdrawals"("booking_id");

-- Store orders: refused at the door, and cancelled by the customer.
ALTER TABLE "store_orders"
  ADD COLUMN "refused_at" TIMESTAMP(3),
  ADD COLUMN "cancel_reason" TEXT,
  ADD COLUMN "cancelled_at" TIMESTAMP(3);

-- One refund request per order.
CREATE UNIQUE INDEX "refund_requests_order_id_key" ON "refund_requests"("order_id");
