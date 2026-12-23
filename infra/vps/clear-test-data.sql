-- Empties everything people did in the apps while testing. Run by clear-test-data.sh, which takes a backup first.
-- Stays: admin and staff logins, settings, grooming packages with their prices, add-ons, areas and walk prices.
-- Goes:  customers, partners, pets, bookings, orders, payments, chats, tickets, and the copied shop and cities (they are
--        copied again from whichever website the server is connected to).
BEGIN;
DO $$
DECLARE
  keep text[] := ARRAY['_prisma_migrations','spatial_ref_sys','users','user_profiles','staff_profiles','platform_settings',
    'add_ons','grooming_packages','grooming_package_items','grooming_package_city_prices','service_areas','neighborhoods','walk_pricing'];
  list text;
BEGIN
  SELECT string_agg(format('%I', tablename), ', ') INTO list FROM pg_tables WHERE schemaname = 'public' AND NOT (tablename = ANY (keep));
  -- No CASCADE on purpose: if a kept table ever points at an emptied one, this stops with an error and nothing changes.
  EXECUTE 'TRUNCATE ' || list;
END $$;
DELETE FROM user_profiles WHERE user_id IN (SELECT id FROM users WHERE role IN ('customer', 'partner'));
DELETE FROM users WHERE role IN ('customer', 'partner');
COMMIT;
SELECT role::text AS "logins kept", count(*) FROM users GROUP BY 1;
