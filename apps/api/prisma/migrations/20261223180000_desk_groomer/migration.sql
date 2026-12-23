-- The desk gave the job to a groomer outside the app: partners are not offered it while this is set.
ALTER TABLE "bookings" ADD COLUMN "desk_groomer" TEXT;
