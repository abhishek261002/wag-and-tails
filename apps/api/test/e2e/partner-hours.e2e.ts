// Partners' working hours decide who is RUNG about a job (push + popup). They never hide a job from Open jobs.
import { APP_CUSTOMER, PARTNERS, api, cleanupAuditBookings, istDate, login, otpLogin, preflight, resetWorld, signedApi, sql, userId, wp, wpRest } from './helpers';

const KARAN = { email: 'karan.joshi@wagpartner.in', phone: '+919900004444', password: 'Partner@123' };
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
let cust = '', aman = '', karan = '', amanId = '', karanId = '', petId = '', addrId = '';

const dayOf = (date: string) => DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]!;
const setHours = (id: string, rows: { day: string; start: string; end: string }[]) => {
  sql(`delete from partner_availability where partner_id='${id}'`);
  for (const r of rows) sql(`insert into partner_availability (partner_id, day, start_time, end_time) values ('${id}','${r.day}','${r.start}','${r.end}')`);
};
// Rung = a "Walk Request" notification for that partner about that booking.
const rung = (partner: string, booking: string) => Number(sql(`select count(*) from notifications where user_id='${partner}' and title like 'Walk Request%' and data::text like '%${booking}%'`)) > 0;
const openIds = async (token: string) => ((await api(token, 'GET', '/partner/jobs/open')).b as { bookingId: string }[]).map((j) => j.bookingId);

async function walk(scheduleNow: boolean, at?: string) {
  const r = await api(cust, 'POST', '/bookings/walking', { petId, durationMinutes: 30, scheduleNow, ...(scheduleNow ? {} : { scheduledAt: at }), addressId: addrId, paymentMethod: 'cash_after_service' });
  if (r.s !== 201) throw new Error(`walk refused: ${r.s} ${JSON.stringify(r.b)}`);
  const id = r.b.id as string;
  // A walk booked for later is announced by the reminder job, which opens the search first and then runs this same search.
  if (!scheduleNow) sql(`update bookings set status='searching_partner' where id='${id}' and status in ('confirmed','pending_payment')`);
  expect((await api(cust, 'POST', `/walking/${id}/search-partners`)).s).toBeLessThan(300);
  return id;
}

beforeAll(async () => {
  await preflight();
  resetWorld();
  sql(`update partner_profiles set city='Lucknow', is_online=true, status='approved', current_lat=26.8467, current_lng=80.9462 where user_id in (select id from users where phone in ('${KARAN.phone}','${PARTNERS.aman.phone}'))`);
  aman = await login(PARTNERS.aman.email, PARTNERS.aman.password);
  karan = await login(KARAN.email, KARAN.password);
  amanId = userId(PARTNERS.aman.phone);
  karanId = userId(KARAN.phone);
  cust = await otpLogin(APP_CUSTOMER);
  const custId = userId(APP_CUSTOMER);
  petId = sql(`select id from pets where customer_id='${custId}' and species='dog' and is_active limit 1`);
  addrId = sql(`select id from addresses where user_id='${custId}' and city='Lucknow' and pincode ~ '^[0-9]{6}$' limit 1`);
});
afterAll(() => {
  try {
    cleanupAuditBookings();
    sql(`update bookings set status='cancelled' where type='walking' and status in ('searching_partner','needs_partner','accepted','confirmed') and customer_id=(select id from users where phone='${APP_CUSTOMER}')`);
    setHours(amanId, []);
    setHours(karanId, []);
    sql(`update partner_profiles set is_online=false where user_id='${karanId}'`);
  } catch { /* best effort */ }
});

describe('a walk booked for a set time', () => {
  const date = istDate(4);
  const day = dayOf(date);

  beforeAll(() => {
    setHours(amanId, []); // never saved: a walker counts as working 6 am – 8 pm
    setHours(karanId, [{ day, start: '14:00', end: '19:00' }]); // afternoons only
  });

  it('rings only the walkers on duty at that time, and the off-duty walker still sees the job', async () => {
    const id = await walk(false, `${date}T11:00:00+05:30`);
    expect(rung(amanId, id)).toBe(true); // default hours cover 11 am
    expect(rung(karanId, id)).toBe(false); // starts at 2 pm
    expect(await openIds(karan)).toContain(id); // still in Open jobs: he can claim it
    expect(await openIds(aman)).toContain(id);
  });

  it('rings everyone whose hours cover the time', async () => {
    const id = await walk(false, `${date}T15:00:00+05:30`);
    expect(rung(amanId, id)).toBe(true);
    expect(rung(karanId, id)).toBe(true);
  });

  it('does not ring anyone for a time before the day starts, but the job is still open', async () => {
    setHours(amanId, [{ day, start: '09:00', end: '19:00' }]);
    const id = await walk(false, `${date}T07:30:00+05:30`);
    setHours(amanId, []);
    expect(rung(amanId, id)).toBe(false);
    expect(rung(karanId, id)).toBe(false);
    expect(await openIds(aman)).toContain(id);
  });

  it('a walker with no hours for that weekday is not rung, a walker who never saved hours is', async () => {
    const other = DAYS[(DAYS.indexOf(day) + 1) % 7]!;
    setHours(karanId, [{ day: other, start: '09:00', end: '19:00' }]);
    const id = await walk(false, `${date}T11:00:00+05:30`);
    expect(rung(karanId, id)).toBe(false);
    expect(rung(amanId, id)).toBe(true);
  });
});

describe('a walk wanted right now', () => {
  it('is never held back by hours: a walker who is online is rung even if today is off for him', async () => {
    const today = dayOf(istDate(0));
    setHours(karanId, [{ day: DAYS[(DAYS.indexOf(today) + 3) % 7]!, start: '09:00', end: '19:00' }]); // not today
    const id = await walk(true);
    expect(rung(karanId, id)).toBe(true);
  });
});

describe('the admin panel shows the hours', () => {
  it('the list and the detail carry each partner\'s hours and who is on duty now', async () => {
    setHours(amanId, [...['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((d) => ({ day: d, start: '09:00', end: '19:00' }))]);
    setHours(karanId, []);
    const list = await signedApi('GET', 'connector/panel/partners', { query: { status: 'approved' } });
    expect(list.s).toBe(200);
    const a = list.b.list.find((p: any) => p.id === amanId);
    const k = list.b.list.find((p: any) => p.id === karanId);
    expect(a.hours.saved).toBe(true);
    expect(a.hours.summary).toBe('Mon–Sat 9:00 am – 7:00 pm · Sun off');
    expect(a.hours.week.sun).toBeNull();
    expect(typeof a.hours.onDutyNow).toBe('boolean');
    expect(k.hours.saved).toBe(false);
    expect(k.hours.summary).toBe('Every day 9:00 am – 7:00 pm');
    const one = await signedApi('GET', `connector/panel/partners/${amanId}`);
    expect(one.s).toBe(200);
    expect(one.b.hours.summary).toBe('Mon–Sat 9:00 am – 7:00 pm · Sun off');
  });

  it('the website plugin passes them through to its Partners page', () => {
    const admin = wp(`$u = get_users( array( 'role' => 'administrator', 'number' => 1 ) ); echo $u ? $u[0]->user_login : '';`);
    const list = wpRest(admin, 'GET', '/wt/v1/panel/partners', undefined, { status: 'approved' });
    expect(list.s).toBe(200);
    const a = list.d.list.find((p: any) => p.id === amanId);
    expect(a.hours.summary).toBe('Mon–Sat 9:00 am – 7:00 pm · Sun off');
    const one = wpRest(admin, 'GET', `/wt/v1/panel/partners/${amanId}`);
    expect(one.s).toBe(200);
    expect(one.d.hours.week.sat).toEqual({ start: '09:00', end: '19:00' });
    expect(one.d.hours.week.sun).toBeNull();
  });
});
