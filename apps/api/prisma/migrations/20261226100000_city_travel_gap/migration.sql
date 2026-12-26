-- Travel time between two jobs of the same partner, set per city in the website's admin panel (Cities & walking).
ALTER TABLE "wp_cities" ADD COLUMN "gap_minutes" INTEGER;
