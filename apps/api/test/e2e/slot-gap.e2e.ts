// Client requests, 26 Dec 2026: slot step and travel time per city, locking time slots, one partner never booked twice around
// the same time, and the late-cancel charge when one of the website's own groomers has the booking.
import {
  ADMIN, APP_CUSTOMER, PARTNERS, TEST_PHONE, api, cleanupAuditBookings, freeSlots, istDate, jobByRef, login, otpLogin, preflight, resetWorld,
  signedApi, signedWp, sql, userId, waitFor, websiteBooking, wp, wpRest,
} from './helpers';

jest.setTimeout(300_000);
const DESK = 'e2e_gap_admin';
const OWNER = 'e2e_web_customer';
let ritika = '', aman = '', admin = '', ritikaId = '', blocksBefore = '', cfgBefore = '';
const D = istDate(6), D2 = istDate(7);
const desk = (method: string, route: string, body?: Record<string, any>) =>
  method === 'GET' ? wpRest(DESK, method, route, undefined, body as Record<string, string>) : wpRest(DESK, method, route, body);
const setCity = (id: string, patch: string) => wp(`$c = get_option( 'wt_config' ); foreach ( $c['cities'] as $i => $x ) { if ( '${id}' === $x['id'] ) { $c['cities'][$i] = array_merge( $x, ${patch} ); } } update_option( 'wt_config', $c, false );`);
const job = async (date: string, start: string, extra: Record<string, unknown> = {}) => {
  const ref = websiteBooking(date, start, extra);
  const j = await waitFor(() => (jobByRef(ref).id ? jobByRef(ref) : undefined));
  return { ref, id: j!.id };
};
const claim = (t: string, id: string) => api(t, 'POST', `/partner/jobs/${id}/claim`);
const openIds = async (t: string) => ((await api<any>(t, 'GET', '/partner/jobs/open')).b as any[]).map((j) => j.bookingId);

beforeAll(async () => {
  await preflight();
  resetWorld();
  blocksBefore = wp(`echo base64_encode( serialize( get_option( 'wt_blocks', array() ) ) );`).trim();
  cfgBefore = wp(`echo base64_encode( serialize( get_option( 'wt_config' ) ) );`).trim();
  wp(`$u = get_user_by( 'login', '${DESK}' ); if ( ! $u ) { wp_insert_user( array( 'user_login' => '${DESK}', 'user_pass' => wp_generate_password(), 'user_email' => '${DESK}@example.test', 'display_name' => 'Gap Admin', 'role' => 'administrator' ) ); }`);
  wp(`$u = get_user_by( 'login', '${OWNER}' ); if ( ! $u ) { $id = wp_insert_user( array( 'user_login' => '${OWNER}', 'user_pass' => wp_generate_password(), 'user_email' => '${OWNER}@example.test', 'display_name' => 'Audit Customer', 'role' => 'subscriber' ) ); update_user_meta( $id, 'wt_phone', '${TEST_PHONE}' ); }`);
  setCity('lucknow', `array( 'capacity' => 3, 'step' => 30, 'gap' => 30 )`);
  admin = await login(ADMIN.email, ADMIN.password);
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  aman = await login(PARTNERS.aman.email, PARTNERS.aman.password);
  ritikaId = userId(PARTNERS.ritika.phone);
  await api(admin, 'POST', '/admin/wp/sync');
}, 200_000);
afterAll(async () => {
  if (blocksBefore) wp(`update_option( 'wt_blocks', unserialize( base64_decode( '${blocksBefore}' ) ), false );`);
  if (cfgBefore) wp(`update_option( 'wt_config', unserialize( base64_decode( '${cfgBefore}' ) ), false );`);
  wp(`foreach ( wt_rec_list( 'groomer', array( 'phone' => '9123400090' ), 'id ASC', 10 ) as $g ) { wt_rec_delete( 'groomer', $g['id'] ); } require_once ABSPATH . 'wp-admin/includes/user.php'; $u = get_user_by( 'login', '${DESK}' ); if ( $u ) { wp_delete_user( $u->ID ); }`);
  await api(admin, 'POST', '/admin/wp/sync');
  cleanupAuditBookings();
});

describe('per-city times', () => {
  it('Hyderabad, Mumbai and Pune start at 45 minutes, the others at 30, and both reach the apps', async () => {
    const c = (await signedWp('GET', '/wt/v1/connector/config')).b.cities as any[];
    const of = (id: string) => c.find((x) => x.id === id);
    for (const id of ['hyderabad', 'north-mumbai', 'south-mumbai', 'pune']) expect(of(id)).toMatchObject({ step: 45, gap: 45 });
    for (const id of ['kanpur', 'indore']) expect(of(id)).toMatchObject({ step: 30, gap: 30 });
    expect(sql(`select gap_minutes from wp_cities where id='pune'`)).toBe('45');
    expect(sql(`select gap_minutes from wp_cities where id='kanpur'`)).toBe('30');
  });
  it('slots follow the city: every 45 minutes in Pune', async () => {
    expect((await freeSlots(D, 'pune')).slice(0, 3)).toEqual(['09:00', '09:45', '10:30']);
    expect((await freeSlots(D, 'lucknow')).slice(0, 3)).toEqual(['09:00', '09:30', '10:00']);
  });
  it('changing the travel time changes when the next slot opens, to the minute', async () => {
    setCity('indore', `array( 'capacity' => 1, 'gap' => 50 )`);
    const mins = (await signedWp('GET', '/wt/v1/connector/slots', { query: { city: 'indore', date: D, pkg: 'pkfull' } })).b.mins as number;
    websiteBooking(D, '09:00', { city: 'indore', address: 'House 7, Vijay Nagar, Indore', pincode: '452010', phone: '9123400011' });
    const next = 540 + mins + 50;
    const hm = `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
    expect((await freeSlots(D, 'indore'))[0]).toBe(hm);
  });
});

describe('customers book from tomorrow (client, 28 Dec 2026)', () => {
  const today = istDate(0);
  const sameDay = (list: string) => wp(`$c = get_option( 'wt_config' ); $c['settings']['sameDayCities'] = array( ${list} ); update_option( 'wt_config', $c, false );`);
  const slotsOf = async (date: string) => (await signedWp('GET', '/wt/v1/connector/slots', { query: { city: 'lucknow', date, pkg: 'pkfull' } })).b.slots as { start: string; free: boolean }[];
  beforeAll(async () => { sameDay(''); await api(admin, 'POST', '/admin/wp/sync'); });
  it('today is listed but every time is booked, whatever the hour; tomorrow is open', async () => {
    const t = await slotsOf(today);
    expect(t.length).toBeGreaterThan(5);
    expect(t.some((s) => s.free)).toBe(false);
    expect((await slotsOf(istDate(1))).some((s) => s.free)).toBe(true);
    expect(() => websiteBooking(today, '18:00')).toThrow(/tomorrow/);
  });
  it('the app gets the booked times too when it asks, and only free ones otherwise', async () => {
    const cust = await otpLogin(APP_CUSTOMER);
    const cid = userId(APP_CUSTOMER);
    const addr = sql(`select id from addresses where user_id='${cid}' and lower(city)='lucknow' limit 1`) || sql(`select id from addresses where user_id='${cid}' limit 1`);
    const pkg = sql(`select id from grooming_packages where wp_id='pkfull'`);
    const q = (extra: string, date = today) => api<any[]>(cust, 'GET', `/grooming/slots?packageId=${pkg}&date=${date}&addressId=${addr}&cityId=lucknow${extra}`);
    const all = (await q('&taken=1')).b;
    expect(all.length).toBeGreaterThan(5);
    expect(all.every((s) => s.free === false && !Number.isNaN(Date.parse(s.at)))).toBe(true);
    expect((await q('')).b).toEqual([]);
    expect(typeof (await q('', istDate(1))).b[0]).toBe('string');
    expect((await api<any>(cust, 'GET', '/config/booking')).b.sameDayCities ?? 'missing').toEqual([]);
  });
  it('a city the admin ticks for same-day no longer has the whole day closed', async () => {
    sameDay(`'lucknow'`);
    expect((await slotsOf(today)).length).toBeLessThanOrEqual((await slotsOf(istDate(1))).length);
    expect(() => websiteBooking(today, '18:00')).not.toThrow(/tomorrow/);
    sameDay('');
  });
});

describe('locking a time slot', () => {
  it('a locked slot is closed on the website and for the app, and opens again', async () => {
    const r = desk('POST', '/wt/v1/admin/blocks', { city: 'lucknow', svc: 'grooming', from: D, to: D, start: '13:00', end: '13:30', note: 'Locked slot' });
    expect(r.s).toBe(200);
    expect(await freeSlots(D)).not.toContain('13:00');
    expect(() => websiteBooking(D, '13:00')).toThrow(/refused/);
    const day = desk('GET', '/wt/v1/admin/blocks/day', { city: 'lucknow', date: D, svc: 'grooming' }).d;
    expect(day.slots.find((s: any) => s.start === '13:00')).toMatchObject({ state: 'locked', id: r.d.block.id });
    expect(day.slots.find((s: any) => s.start === '13:30')).toMatchObject({ state: 'open' });
    expect(desk('POST', '/wt/v1/admin/blocks', { action: 'delete', id: r.d.block.id }).s).toBe(200);
    expect(await freeSlots(D)).toContain('13:00');
  });
  it('customers cannot lock slots', () => {
    expect([401, 403]).toContain(wpRest(OWNER, 'POST', '/wt/v1/admin/blocks', { city: 'lucknow', from: D, to: D, allDay: 1 }).s);
    expect([401, 403]).toContain(wpRest(null, 'GET', '/wt/v1/admin/blocks/day', undefined, { city: 'lucknow', date: D }).s);
  });
  it('a time locked for walks refuses a walk in the app but leaves grooming open', async () => {
    const r = desk('POST', '/wt/v1/admin/blocks', { city: 'all', svc: 'walking', from: D2, to: D2, start: '11:00', end: '12:00' });
    expect(r.s).toBe(200);
    expect(await freeSlots(D2)).toContain('11:00');
    await api(admin, 'POST', '/admin/wp/sync');
    sql(`update wp_cities set walking=true where id in ('kanpur','lucknow')`);
    const cust = await otpLogin(APP_CUSTOMER);
    const cid = userId(APP_CUSTOMER);
    const pet = sql(`select id from pets where customer_id='${cid}' and species='dog' limit 1`);
    const addr = sql(`select id from addresses where user_id='${cid}' and lower(city) in ('lucknow','kanpur') limit 1`);
    const mins = Number(sql(`select duration_minutes from walk_pricing where is_active limit 1`));
    const walk = (hm: string, extra = {}) => api(cust, 'POST', '/bookings/walking', { petId: pet, durationMinutes: mins, scheduleNow: false, scheduledAt: `${D2}T${hm}:00+05:30`, addressId: addr, paymentMethod: 'cash_after_service', ...extra });
    const no = await walk('11:30');
    expect(no.s).toBe(409);
    expect((no.b as any).code ?? JSON.stringify(no.b)).toContain('WALK_TIME_CLOSED');
    const yes = await walk('15:00');
    expect(yes.s).toBe(201);
    sql(`update bookings set status='cancelled' where id='${(yes.b as any).id}'`);
  });
});

describe('one partner is never booked twice around the same time', () => {
  let a = { ref: '', id: '' }, b = { ref: '', id: '' }, c = { ref: '', id: '' };
  it('after taking 10:00, a job inside the travel time is hidden and refused; one after it is fine', async () => {
    const len = (await signedWp('GET', '/wt/v1/connector/slots', { query: { city: 'lucknow', date: D2, pkg: 'pkfull' } })).b.mins as number;
    expect(len).toBe(90); // 10:00 to 11:30, free again at 12:00
    a = await job(D2, '10:00');
    b = await job(D2, '11:30');
    c = await job(D2, '12:00');
    expect((await claim(ritika, a.id)).s).toBeLessThan(300);
    const open = await openIds(ritika);
    expect(open).not.toContain(b.id);
    expect(open).toContain(c.id);
    expect(await openIds(aman)).toContain(b.id);
    const no = await claim(ritika, b.id);
    expect(no.s).toBe(409);
    expect(JSON.stringify(no.b)).toContain('12:00 pm');
    expect((await claim(ritika, c.id)).s).toBeLessThan(300);
  });
  it('website customers are not offered the partner at that time, and the desk cannot assign them', async () => {
    const q = (start: string) => signedApi('GET', 'connector/desk/choosable', { query: { city: 'lucknow', petType: 'Dog', date: D2, start, mins: '60' } });
    expect((await q('11:30')).b.partners.map((p: any) => p.id)).not.toContain(ritikaId);
    expect((await q('15:00')).b.partners.map((p: any) => p.id)).toContain(ritikaId);
    const r = desk('POST', '/wt/v1/desk/apps/assign', { ref: b.ref, partnerId: ritikaId });
    expect(r.s).toBe(409);
    expect(JSON.stringify(r.d)).toContain('free from');
    expect(jobByRef(b.ref).partnerId).toBe('');
  });
  it('two clashing jobs accepted at the same moment: only one goes through', async () => {
    const [x, y] = [await job(D, '16:00'), await job(D, '16:30')];
    const s = (await Promise.all([claim(ritika, x.id), claim(ritika, y.id)])).map((r) => r.s);
    expect(s.filter((n) => n < 300)).toHaveLength(1);
    expect(s.filter((n) => n === 409)).toHaveLength(1);
  });
});

describe("our own groomers (WhatsApp)", () => {
  it('the travel time holds for them too, and a late cancel costs ₹300', async () => {
    const g = desk('POST', '/wt/v1/desk/groomers', { name: 'Gap Groomer', phone: '9123400090', city: 'lucknow', pincode: '226010', lat: 26.86, lng: 80.98, radius: 10 }).d.groomer.id;
    const D3 = istDate(8);
    const x = await job(D3, '10:00'), y = await job(D3, '11:30');
    expect(desk('POST', '/wt/v1/desk/groomers/assign', { ref: x.ref, groomerId: g, notify: 0 }).s).toBe(200);
    const no = desk('POST', '/wt/v1/desk/groomers/assign', { ref: y.ref, groomerId: g, notify: 0 });
    expect(no.s).toBe(409);
    expect(JSON.stringify(no.d)).toContain('12:00pm');
    sql(`update bookings set scheduled_at = now() + interval '5 hours' where id='${x.id}'`);
    const cust = await otpLogin('+91' + TEST_PHONE);
    const q = await api<any>(cust, 'GET', `/bookings/${x.id}/cancel-quote`);
    expect(q.b).toMatchObject({ outcome: 'fee', fee: 300 });
  });
});
