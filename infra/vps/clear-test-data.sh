#!/usr/bin/env bash
# Delete all TEST data from the apps' server, ONCE, before connecting it to the real website. Run ON THE VPS, as root:
#     bash /opt/wag/app/infra/vps/clear-test-data.sh
# It touches only the apps' database on this server, never the website. A backup is taken first; to undo:
#     bash /opt/wag/restore.sh /opt/wag/backups/db-<the newest one>.dump
# Never run it after real customers or partners have started using the apps.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run as root."; exit 1; }
cd /opt/wag
. /opt/wag/.secrets
q() { PGPASSWORD="$DB_PASS" psql -h 127.0.0.1 -U wag -d wagandtails -v ON_ERROR_STOP=1 "$@"; }

echo "In the apps' database right now:"
q -tAc "SELECT '  '||role||' accounts: '||count(*) FROM users GROUP BY role UNION ALL SELECT '  bookings: '||count(*) FROM bookings UNION ALL SELECT '  store orders: '||count(*) FROM store_orders"
echo
echo "All customers, partners, bookings and orders above will be deleted. Admin and staff logins stay."
read -rp 'Type CLEAR to go on: ' OK
[ "$OK" = "CLEAR" ] || { echo "Nothing changed."; exit 1; }

echo "Backup first..."
sudo -u wag /opt/wag/backup.sh
systemctl stop wag-api
trap 'systemctl start wag-api' EXIT
q -f /opt/wag/app/infra/vps/clear-test-data.sql
echo "Done. The API is starting; cities, prices and the shop are copied again from the website within 10 minutes."
