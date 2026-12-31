-- Where a partner's earnings are sent: a bank account (with the holder's name) or a UPI ID.
ALTER TABLE "partner_profiles" ADD COLUMN "bank_account_name" TEXT;
ALTER TABLE "partner_profiles" ADD COLUMN "upi_id" TEXT;
