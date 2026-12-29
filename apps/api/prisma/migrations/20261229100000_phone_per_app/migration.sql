-- One phone number (and email) can have a customer account and a partner account: unique per kind of account.
CREATE UNIQUE INDEX "users_phone_role_key" ON "users"("phone", "role");
CREATE UNIQUE INDEX "users_email_role_key" ON "users"("email", "role");
DROP INDEX "users_phone_key";
DROP INDEX "users_email_key";
