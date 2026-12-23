-- Messages the owner sends from the website panel to everyone in the customer app or the partner app.
CREATE TABLE "app_broadcasts" (
    "id" UUID NOT NULL,
    "audience" TEXT NOT NULL,
    "city" TEXT,
    "partner_mode" TEXT,
    "important" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sending',
    "recipients" INTEGER NOT NULL DEFAULT 0,
    "devices" INTEGER NOT NULL DEFAULT 0,
    "pushed" INTEGER NOT NULL DEFAULT 0,
    "sent_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    CONSTRAINT "app_broadcasts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "app_broadcasts_created_at_idx" ON "app_broadcasts"("created_at");
