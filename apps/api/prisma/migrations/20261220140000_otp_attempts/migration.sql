-- Wrong tries per login code, so a code cannot be guessed.
ALTER TABLE "otp_tokens" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "otp_tokens_phone_created_at_idx" ON "otp_tokens"("phone", "created_at");
