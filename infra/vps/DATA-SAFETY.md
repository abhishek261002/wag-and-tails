# Keeping the live website's data safe

The client's website (WordPress + the "Wag & Tails" plugin) is live and holds real bookings, customers and money records. This page says what could go wrong, what protects the data, and the exact order to work in.

## 1. What the update actually does to the website's data

| Question | Answer |
|---|---|
| Does uploading the new plugin delete anything? | No. WordPress replaces the plugin's **files** only. The data lives in the database table `wp_wt_records` (and the options `wt_config`, `wt_db_ver`), which the update does not touch. |
| Was the swap from the live version tested? | Yes, 23 Dec and again 30 Dec 2026, on a throwaway WordPress with sample data made by the live 1.21.1: 169 records, 31 logins, points and settings were identical after installing our version (1.31.1 in the last run), after going back to 1.21.1, and after installing ours again. The new version adds one page, "Delete your account". |
| Does the plugin change the table? | One small, additive change on the first page load after the update: a new column `rev` (default 0) and one index. No row is changed or removed. (`WT_DB_VER` 1 → 2, `dbDelta`.) |
| Does anything reach the backend straight after the upload? | No. The Connector is **off** until two lines (`WT_CONNECTOR_SECRET`, `WT_CONNECTOR_URL`) are added to `wp-config.php`. Until then the plugin behaves like the old version. |
| Can the website lose data if the backend is down? | No. The website keeps its own records; the backend is only told about new events, and the backend keeps retrying writes for about half a day, and the plugin is the source of truth. Both sides keep working alone. |
| Which website data is copied to the backend once linked? | What is needed to dispatch a groomer: booking details, customer name, phone, address, pet name, package, price and status; prices and cities are read the other way (website → backend). Payment-card data never exists on either side (Razorpay holds it). Nothing is copied before you add the secret. |
| Is the traffic protected? | Yes: HTTPS only, and every call is signed (HMAC-SHA256 with a shared secret, timestamp, one-time nonce). A call without the right signature is refused, and a recorded call cannot be replayed. |

## 1b. Aadhaar numbers and photos of partners

Stored on the VPS, never in WordPress. The number is encrypted in the backend database and the photos are encrypted files in a private folder; the plugin shows them only when a logged-in owner or staff member clicks **Show**, and each click is written to the Activity log. WordPress backups and the website's database never contain them. The VPS backups contain only the encrypted forms; the key (`AADHAAR_ENC_KEY`) is kept separately and must be saved in a password manager.

## 2. Rules that keep it secure

1. **Back up before touching the website.** Two copies: the Hostinger full backup/snapshot **and** a database export you download (phpMyAdmin → Export → Quick → SQL). Keep the downloaded file on your PC; a backup that only lives on the same server is not a backup.
2. **Count before and after.** In phpMyAdmin run (replace `wp_` if the site's prefix differs):
   `SELECT type, COUNT(*) FROM wp_wt_records GROUP BY type;`
   Save a screenshot. After the update the same query must show the same numbers (the same or more only if customers booked in between).
3. **One change at a time, with a pause:** (a) backend on the VPS, (b) plugin upload, (c) wp-config lines. Check after each. Never combine them.
4. **Quiet hour:** late evening, not during a sale or the morning rush.
5. **The secret** (`WT_CONNECTOR_SECRET` = `WP_CONNECTOR_SECRET`) is generated once, pasted directly into the two files, never sent by chat or email, never put in the Git repository. Anyone who has it can talk to the website's booking desk.
6. **The VPS database and Redis are closed to the internet** (the setup script does this; the firewall opens only 22, 80, 443). The admin account of the backend should use a long password.
7. **Never run the tests or experiments against the live site.** Tests use the local copy only.

## 3. Order of work (nothing touches the live website until step D)

**A. Backend alone on the VPS** (README steps 1–6). The website is not involved. If something is wrong here, the live site cannot be affected.

**B. Take the backups** (rule 1), save the counts (rule 2).

**C. Optional but recommended: a rehearsal on a copy.** Import the database export into the local staging site (`infra/wp-staging`) or a Hostinger staging copy if the plan offers one, upload `wag-and-tails.zip` there, open a page, and check the counts are identical. This is the same upgrade the live site will get, done where it cannot hurt.

**D. Upgrade the live plugin.**
1. WordPress admin → Plugins → Add New → Upload Plugin → `wag-and-tails.zip` (built by `build-plugin-zip.py`) → **Replace current with uploaded**.
2. Open the website home page once, then the plugin's admin page.
3. Run the count query again. Same numbers? Open a few old bookings in the admin panel: details intact? Make a test booking on the booking page and cancel it. The site is now on the new plugin with the Connector still **off**.

**D2. Settings to bring over from staging** (in the plugin panel, once the count check in D passes).
1. Do **not** copy the "Staging safety" or "Staging link" plugins to the live site. They block messages and payments.
2. Packages & prices: leave prices and minutes as they are on the live site (user's decision, 28 Dec 2026).
3. Walk plans: add "30-minute walk" and "60-minute walk" at the prices the client confirms (staging uses Rs 199 and Rs 349). Customers see them in the walk form at once. The monthly plans stay as they are.
4. Settings, WhatsApp: fill in the same template names as staging, including `wag_groomer_on_the_way` for "Groomer on the way". Its link opens the tracking page, which shows the start and end codes.
5. Payments: the live site keeps its own live Razorpay keys. Staging only ever gets test keys.
6. Settings, Same-day booking: untick every city. The client wants customers to book from tomorrow, but the live site still has Kanpur and Lucknow ticked, and the update keeps what is saved.
7. Booking coupons (needs plugin 1.32.0): PAMPER, tick "First booking only". Leave FESTIVAL as it is on the live site (all packages, minimum Rs 1,699; user's decision, 31 Dec 2026). The update does not set these by itself.

**E. Clear the apps' test data, then link the two sides.** First, on the VPS as root: `bash /opt/wag/app/infra/vps/clear-test-data.sh` (only while no real customer or partner uses the apps; it backs up first). Then: Add the two `define` lines to `wp-config.php` (README step 9), add the two `WP_CONNECTOR_*` lines on the VPS and restart. Then `GET /api/v1/admin/wp/status` must show `lastError: null`.

**E1. Bookings made on the website before the link.** Only bookings created or changed in the 24 hours before linking reach the partner app by themselves. Older upcoming ones stay on the booking desk, and those customers are told to contact you to change or cancel. To send one to the partner app, open it on the desk, choose Edit booking and save; it arrives within about 2 minutes.

**E2. Create both Google reviewer accounts again** (+91 60000 00001 customer, +91 60000 00002 partner). The clearing script deletes them. Make one Lucknow booking from the customer one before submitting the partner app. The test partner must be switched to **Online** to see it. The text for Google is in docs/google-review-instructions.md.

**F. Smoke test with one real partner phone** (docs/deploy-wp-integration.md, section 6), then watch the first week.

**E3. Connect BigShip (deliveries), after our plugin (1.31.1 or newer) is on the live site.** Do NOT install BigShip's own WordPress plugin; ours uses their API. In the plugin panel, Settings, BigShip deliveries: enter the BigShip login email, password and access key. Fill the blank product weights and sizes on the live site as on staging (products 843, 832, 331, 297, 810). Then open one real order, press "See couriers and prices", book it, print the label, and cancel it before pickup if it was only a test. Booking takes money from the BigShip balance.

## 4. If something looks wrong (rollback, any time)

| Problem | Fix | Data lost? |
|---|---|---|
| Link misbehaves | Remove the two `define` lines from `wp-config.php`. The plugin is back to old behaviour at once. Optional: comment the two `WP_CONNECTOR_*` lines on the VPS and `sudo systemctl restart wag-api`. | No |
| New plugin shows an error | Upload the live site's previous zip, 1.21.1 (`wp_latest_plugin_fromclient/`, Replace current). The extra `rev` column is harmless. | No |
| Records changed or missing (should not happen) | Restore the database export from rule 1 through phpMyAdmin → Import, or restore the Hostinger backup. | Only bookings made after the backup, which you re-enter from the Notifications log / payment dashboard |
| Backend broken after an update | `bash /opt/wag/restore.sh /opt/wag/backups/db-<latest before the update>.dump` | Only data since that backup |

## 5. Ongoing

- The backend backs itself up every night (14 days kept, and before each deploy). Copy the backups off the server: Hostinger's weekly VPS backup/snapshot is a second layer; for a third, set up `offsite.conf` (README, "Backups").
- Updating the plugin later: repeat B and D.
- Keep `AADHAAR_HASH_PEPPER`, `JWT_*` and the connector secret in a password manager. Losing the pepper makes stored KYC hashes useless.
