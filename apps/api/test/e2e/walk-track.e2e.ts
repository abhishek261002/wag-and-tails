// A dog walk's path: the walker's live positions during the walk become its route and distance, which the customer's
// live map reads. Against the real local stack (API :3001, local database).
import { APP_CUSTOMER, PARTNERS, api, cleanupAuditBookings, login, otpLogin, preflight, resetWorld, sleep, sql, userId } from './helpers';

const KARAN = { email: 'karan.joshi@wagpartner.in', phone: '+919900004444', password: 'Partner@123' };
let cust = '', aman = '', karan = '', custId = '', petId = '', addrId = '', walkId = '';

// Lucknow, near the test customer. 0.0001° of latitude is about 11 m.
const LAT = 26.8467, LNG = 80.9462;
const move = async (lat: number, lng: number) => {
  const r = await api(aman, 'POST', '/partner/location', { lat, lng });
  expect(r.s).toBeLessThan(300);
  await sleep(1150); // the server takes one position per walker per second
};
const points = () => Number(sql(`select count(*) from walk_location_points p join walk_sessions s on s.id=p.session_id where s.booking_id='${walkId}'`));

beforeAll(async () => {
  await preflight();
  resetWorld();
  sql(`update partner_profiles set current_lat=${LAT}, current_lng=${LNG} where user_id=(select id from users where phone='${PARTNERS.aman.phone}')`);
  aman = await login(PARTNERS.aman.email, PARTNERS.aman.password);
  karan = await login(KARAN.email, KARAN.password);
  cust = await otpLogin(APP_CUSTOMER);
  custId = userId(APP_CUSTOMER);
  petId = sql(`select id from pets where customer_id='${custId}' and species='dog' and is_active limit 1`);
  addrId = sql(`select id from addresses where user_id='${custId}' and city='Lucknow' and pincode ~ '^[0-9]{6}$' limit 1`);
  // No other live job for Aman, so his positions go to this walk.
  sql(`update bookings set status='cancelled' where partner_id=(select id from users where phone='${PARTNERS.aman.phone}') and status in ('assigned','accepted','partner_on_the_way','arrived','in_progress')`);
});
afterAll(() => {
  try {
    if (walkId) sql(`update bookings set status='cancelled' where id='${walkId}' and status <> 'completed'`);
    cleanupAuditBookings();
  } catch { /* best effort */ }
});

it('the walker heads over: positions before the walk are not part of its path', async () => {
  const at = new Date(Date.now() + 4 * 86_400_000).toISOString();
  const r = await api(cust, 'POST', '/bookings/walking', { petId, durationMinutes: 30, scheduleNow: false, scheduledAt: at, addressId: addrId, paymentMethod: 'cash_after_service' });
  expect(r.s).toBe(201);
  walkId = r.b.id;
  sql(`update bookings set status='searching_partner' where id='${walkId}' and status in ('confirmed','pending_payment')`);
  expect((await api(aman, 'POST', `/walking/${walkId}/accept`)).s).toBeLessThan(300);
  expect((await api(aman, 'PATCH', `/partner/jobs/${walkId}/on-the-way`, {})).s).toBe(200);
  await move(LAT - 0.002, LNG);
  const before = await api(cust, 'GET', `/walking/${walkId}/track`);
  expect(before.s).toBe(200);
  expect(before.b.points).toHaveLength(0);
  expect(before.b.distanceMeters).toBe(0);
  expect(before.b.current).toMatchObject({ lat: LAT - 0.002, lng: LNG }); // the customer sees the walker coming
  expect(before.b.home).toBeTruthy();
});

it('during the walk every real step is recorded; wobble and impossible jumps are not', async () => {
  expect((await api(aman, 'PATCH', `/partner/jobs/${walkId}/arrived`, {})).s).toBe(200);
  await api(aman, 'POST', `/partner/jobs/${walkId}/before-photos`, { urls: ['https://example.com/b.jpg'] });
  const otp = sql(`select start_otp from bookings where id='${walkId}'`);
  expect((await api(aman, 'PATCH', `/partner/jobs/${walkId}/verify-start`, { otp })).s).toBe(200);

  await move(LAT, LNG); // start of the walk
  for (let i = 1; i <= 5; i++) await move(LAT + i * 0.0001, LNG); // 5 steps of ~11 m north
  await move(LAT + 0.00051, LNG + 0.00001); // ~1.5 m: GPS wobble, ignored
  await move(LAT + 0.0105, LNG); // ~1.1 km in a second: a bad fix, dropped

  expect(points()).toBe(6);
  const t = await api(cust, 'GET', `/walking/${walkId}/track`);
  expect(t.s).toBe(200);
  expect(t.b.status).toBe('in_progress');
  expect(t.b.points).toHaveLength(6);
  expect(t.b.points[0]).toMatchObject({ lat: LAT, lng: LNG });
  expect(t.b.distanceMeters).toBeGreaterThan(53); // 5 × 11.1 m
  expect(t.b.distanceMeters).toBeLessThan(58);
  expect(t.b.startedAt).toBeTruthy();
  // The walker's position is the last good fix the server took (the bad one still moves the live marker; that is fine).
  expect(t.b.current).toBeTruthy();
});

it('only the customer, the walker and staff can see a walk\'s path', async () => {
  expect((await api(aman, 'GET', `/walking/${walkId}/track`)).s).toBe(200);
  expect((await api(karan, 'GET', `/walking/${walkId}/track`)).s).toBe(404);
  expect((await api(null, 'GET', `/walking/${walkId}/track`)).s).toBe(401);
  const grooming = sql(`select id from bookings where type='grooming' limit 1`);
  if (grooming) expect((await api(cust, 'GET', `/walking/${grooming}/track`)).s).toBe(404);
});

it('after the walk the route stays, with its length and time', async () => {
  sql(`update bookings set session_started_at = now() - interval '31 minutes' where id='${walkId}'`);
  sql(`update walk_sessions set started_at = now() - interval '31 minutes' where booking_id='${walkId}'`);
  await api(aman, 'POST', `/partner/jobs/${walkId}/collect-payment`, { method: 'cash' });
  const otp = sql(`select end_otp from bookings where id='${walkId}'`);
  const checklist = ((await api(aman, 'GET', `/bookings/${walkId}`)).b.package?.items as any[] | undefined)?.map((i) => i.description) ?? [];
  const done = await api(aman, 'PATCH', `/partner/jobs/${walkId}/complete`, { otp, checklistItems: checklist, afterPhotos: ['https://example.com/a.jpg'] });
  expect(done.s).toBe(200);
  // A position after the walk ended adds nothing.
  await move(LAT + 0.0006, LNG);
  const t = await api(cust, 'GET', `/walking/${walkId}/track`);
  expect(t.b.status).toBe('completed');
  expect(t.b.points).toHaveLength(6);
  expect(t.b.endedAt).toBeTruthy();
  expect(t.b.durationSeconds).toBeGreaterThanOrEqual(31 * 60);
  expect(t.b.distanceMeters).toBeGreaterThan(53);
  expect(t.b.current).toBeNull(); // not live any more
});
