// Run with the time rules ON (no TIME_RULES=off): "walk now" only while walks run, no job started before its day, and
// coupons limited to a first booking or to some packages, in the app and on the website.
import { APP_CUSTOMER, PARTNERS, api, freeSlots, istDate, jobByRef, login, otpLogin, preflight, resetWorld, sql, userId, waitFor, websiteBooking, wp, cleanupAuditBookings } from './helpers';

let cust = '', ritika = '', petId = '', addrId = '', full = '', other = '';
const NEW_PHONE = '9123455501';
const coupon = (code: string, set: string) => wp(`$c = get_option('wt_config'); foreach ( $c['coupons'] as &$x ) { if ( '${code}' === $x['code'] ) { ${set} } } unset($x); wt_save_config($c);`);

beforeAll(async () => {
  await preflight();
  resetWorld();
  cust = await otpLogin(APP_CUSTOMER);
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  const id = userId(APP_CUSTOMER);
  petId = sql(`select id from pets where customer_id='${id}' and species='dog' and is_active limit 1`);
  addrId = sql(`select id from addresses where user_id='${id}' and city='Lucknow' and pincode ~ '^[0-9]{6}$' limit 1`);
  full = sql(`select id from grooming_packages where wp_id='pkfull'`);
  other = sql(`select id from grooming_packages where wp_id='pklux'`);
  coupon('PAMPER', `$x['first'] = true;`);
  coupon('FESTIVAL', `$x['pkgs'] = array('pkfull');`);
  sql(`update coupons set first_booking_only=true where code='PAMPER'`);
  sql(`update coupons set wp_package_ids='{pkfull}' where code='FESTIVAL'`);
});
afterAll(() => {
  coupon('PAMPER', `unset($x['first']);`);
  coupon('FESTIVAL', `unset($x['pkgs']);`);
  sql(`update coupons set first_booking_only=false, wp_package_ids='{}' where code in ('PAMPER','FESTIVAL')`);
  try { cleanupAuditBookings(); } catch { /* best effort */ }
});

const discount = (phone: string, code: string, pkg = 'pkfull') => wp(`$q = wt_booking_quote( array( 'city' => 'lucknow', 'pkg' => '${pkg}', 'petType' => 'Dog', 'phone' => '${phone}', 'coupon' => '${code}' ) ); echo is_wp_error($q) ? $q->get_error_message() : $q['discount'];`);

it('a job for a later day cannot be started, and can be on its day', async () => {
  const date = istDate(3);
  const ref = websiteBooking(date, (await freeSlots(date))[0]!);
  const id = (await waitFor(() => jobByRef(ref).id ? jobByRef(ref) : undefined))!.id;
  expect((await api(ritika, 'POST', `/partner/jobs/${id}/claim`)).s).toBeLessThan(300);
  const early = await api(ritika, 'PATCH', `/partner/jobs/${id}/on-the-way`, {});
  expect(early.s).toBe(409);
  expect(early.b.code).toBe('TOO_EARLY');
  sql(`update bookings set scheduled_at=now() where id='${id}'`);
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/on-the-way`, {})).s).toBe(200);
});

it('"walk now" is taken only while walks run', async () => {
  const d = new Date(Date.now() + 330 * 60_000); const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  const open = (m >= 360 && m <= 600) || (m >= 960 && m <= 1200);
  const r = await api(cust, 'POST', '/bookings/walking', { petId, durationMinutes: 30, scheduleNow: true, addressId: addrId, paymentMethod: 'cash_after_service' });
  if (open) expect(r.s).toBe(201);
  else { expect(r.s).toBe(409); expect(r.b.code).toBe('WALK_TIME_CLOSED'); }
});

it('website: a first-booking coupon works for a new number and is refused once that number has booked', async () => {
  wp(`global $wpdb; $wpdb->query("DELETE FROM " . wt_table() . " WHERE type='booking' AND phone='${NEW_PHONE}'");`);
  expect(Number(discount(NEW_PHONE, 'PAMPER'))).toBeGreaterThan(0);
  const date = istDate(5);
  const ref = websiteBooking(date, (await freeSlots(date))[0]!, { phone: NEW_PHONE, coupon: 'PAMPER' });
  await waitFor(() => jobByRef(ref).id);
  expect(discount(NEW_PHONE, 'PAMPER')).toMatch(/only for your first booking/);
  // Saved the plugin's way: a bare status change in the table is undone when our backend writes to the booking.
  wp(`foreach ( wt_rec_list( 'booking', array( 'phone' => '${NEW_PHONE}' ) ) as $b ) { $b['status'] = 'Cancelled'; wt_rec_save( 'booking', $b ); }`);
  expect(Number(discount(NEW_PHONE, 'PAMPER'))).toBeGreaterThan(0); // a cancelled booking does not use it up
  wp(`global $wpdb; $wpdb->query("DELETE FROM " . wt_table() . " WHERE type='booking' AND phone='${NEW_PHONE}'");`);
});

it('website: a coupon for one package is refused on another', () => {
  expect(discount(NEW_PHONE, 'FESTIVAL', 'pklux')).toMatch(/works only on Full Grooming Package/);
  expect(discount(NEW_PHONE, 'FESTIVAL', 'pkfull')).toMatch(/^(200|Add )/); // right package: only the minimum can still stop it
});

it('app: the coupon list says why a coupon cannot be used, and the price check refuses it too', async () => {
  const id = userId(APP_CUSTOMER);
  if (sql(`select count(*) from bookings where customer_id='${id}' and type='grooming' and status='completed'`) === '0') throw new Error('test customer needs a past groom');
  const list = (await api(cust, 'GET', `/coupons/available?service=grooming&orderValue=5000&packageId=${other}`)).b as any[];
  expect(list.find((c) => c.code === 'PAMPER')).toMatchObject({ eligible: false, reason: 'Only for your first booking' });
  expect(list.find((c) => c.code === 'FESTIVAL')).toMatchObject({ eligible: false, reason: 'Only for Full Grooming Package' });
  const right = (await api(cust, 'GET', `/coupons/available?service=grooming&orderValue=5000&packageId=${full}`)).b as any[];
  expect(right.find((c) => c.code === 'FESTIVAL')).toMatchObject({ eligible: true, discount: 200 });
  const oldApp = (await api(cust, 'GET', '/coupons/available?service=grooming&orderValue=5000')).b as any[];
  expect(oldApp.find((c) => c.code === 'FESTIVAL')).toMatchObject({ eligible: true }); // no package sent: the website decides
  const q = await api(cust, 'POST', '/grooming/quote', { packageId: other, addressId: addrId, petId, couponCode: 'FESTIVAL' });
  expect(q.s).toBeGreaterThanOrEqual(400); expect(JSON.stringify(q.b)).toMatch(/works only on Full Grooming/);
});
