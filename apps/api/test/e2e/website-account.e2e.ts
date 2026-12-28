// A customer who booked on the WEBSITE, in "My account": the live booking page (groomer, steps, codes, map link), changing the
// time, cancelling with the app's rules and fees, rating the groomer, saved addresses and the "Get the app" settings.
// Every step is checked against the other two surfaces: the groomer's partner app (API) and the admin panel.
// Runs against the real stack: staging website :8090, the API :3001, the dev database.
import {
  ADMIN, PARTNERS, TEST_PHONE, api, cleanupAuditBookings, freeSlots, http, istDate, jobByRef, login, pluginBooking, preflight, resetWorld,
  signedApi, sql, userId, waitFor, websiteBooking, wp, wpRest,
} from './helpers';

jest.setTimeout(420_000);

const OWNER = 'e2e_web_customer'; // the website account for TEST_PHONE
const STRANGER = 'e2e_web_stranger'; // somebody else's website account
const STRANGER_PHONE = '9123400077';
let ritika = '', admin = '', ritikaId = '';

function ensureWpUser(login: string, phone: string, name: string) {
  wp(`$u = get_user_by( 'login', '${login}' ); if ( ! $u ) { $id = wp_insert_user( array( 'user_login' => '${login}', 'user_pass' => wp_generate_password(), 'user_email' => '${login}@example.test', 'display_name' => '${name}', 'role' => get_role( 'customer' ) ? 'customer' : 'subscriber' ) ); update_user_meta( $id, 'wt_phone', '${phone}' ); update_user_meta( $id, 'billing_phone', '${phone}' ); } else { update_user_meta( $u->ID, 'wt_phone', '${phone}' ); }`);
}
const mine = (ref: string, user = OWNER) => wpRest(user, 'GET', `/wt/v1/me/booking/${ref}`);
const post = (ref: string, what: string, body: Record<string, unknown>, user = OWNER) => wpRest(user, 'POST', `/wt/v1/me/booking/${ref}/${what}`, body);

async function newJob(days: number, extra: Record<string, unknown> = {}) {
  const date = istDate(days);
  const slots = await freeSlots(date);
  const start = slots[0]!;
  const ref = websiteBooking(date, start, extra);
  const job = await waitFor(() => (jobByRef(ref).id ? jobByRef(ref) : undefined));
  return { ref, id: job!.id, date, start, slots };
}
async function runJob(id: string) {
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/on-the-way`, {})).s).toBe(200);
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/arrived`, {})).s).toBe(200);
  await api(ritika, 'POST', `/partner/jobs/${id}/before-photos`, { urls: ['https://example.com/b.jpg'] });
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/verify-start`, { otp: sql(`select start_otp from bookings where id='${id}'`) })).s).toBe(200);
}
/** Changes the visit time behind the website's back. Only once every write is sent: a late answer would put the website's time back. */
async function visitIn(id: string, interval: string) {
  await waitFor(() => (sql(`select count(*) from wp_outbox where booking_id='${id}' and done_at is null and failed_at is null`) === '0' ? true : undefined));
  sql(`update bookings set scheduled_at = now() + interval '${interval}' where id='${id}'`);
}
const istSlot = (id: string) => sql(`select to_char((scheduled_at at time zone 'UTC') at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI') from bookings where id='${id}'`);

beforeAll(async () => {
  await preflight();
  resetWorld();
  ensureWpUser(OWNER, TEST_PHONE, 'Audit Customer');
  ensureWpUser(STRANGER, STRANGER_PHONE, 'Some One Else');
  admin = await login(ADMIN.email, ADMIN.password);
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  ritikaId = userId(PARTNERS.ritika.phone);
  await api(admin, 'POST', '/admin/wp/sync');
}, 300_000);
afterAll(() => { try { cleanupAuditBookings(); } catch { /* best effort */ } });

describe('the booking page follows the job, step by step, and matches the partner app', () => {
  let ref = '', id = '';

  it('a new booking shows "finding a groomer": no groomer, no codes, no map link yet', async () => {
    ({ ref, id } = await newJob(3));
    const r = mine(ref);
    expect(r.s).toBe(200);
    expect(r.d.booking.id).toBe(ref);
    const live = r.d.live;
    expect(live).toBeTruthy();
    expect(['searching', 'offered']).toContain(live.stage);
    expect(live.partner).toBeNull();
    expect(live.startCode).toBeNull();
    expect(live.endCode).toBeNull();
    expect(live.trackUrl).toBeNull();
    expect(live.timeline[0]).toMatchObject({ key: 'booked', done: true });
    expect(live.timeline.slice(1).every((s: any) => !s.done)).toBe(true);
  });

  it('when the groomer accepts in the partner app, the website shows who is coming (short name, rating, no contact details)', async () => {
    expect((await api(ritika, 'POST', `/partner/jobs/${id}/claim`)).s).toBeLessThan(300);
    const live = mine(ref).d.live;
    expect(live.stage).toBe('assigned');
    expect(live.partner.name).toMatch(/^Ritika( S\.)?$/);
    expect(typeof live.partner.rating).toBe('number');
    expect(live.timeline.find((s: any) => s.key === 'assigned').done).toBe(true);
    expect(JSON.stringify(live)).not.toMatch(/\+?91\d{10}|@/);
    // the plugin's own record (what the desk sees) shows the same groomer once the job event arrives
    const plug = await waitFor(async () => { const b = await pluginBooking(ref); return b?.job?.partner?.name ? b : undefined; });
    expect(plug.job.partner.name).toMatch(/Ritika/);
  });

  it('on the way: the start code and the live map link appear (and are the same ones the groomer must enter)', async () => {
    expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/on-the-way`, {})).s).toBe(200);
    const live = mine(ref).d.live;
    expect(live.stage).toBe('on_the_way');
    expect(live.startCode).toBe(sql(`select start_otp from bookings where id='${id}'`));
    expect(live.startCode).toMatch(/^\d{4}$/);
    expect(live.endCode).toBeNull();
    expect(live.trackUrl).toMatch(/^https?:\/\/.+\/api\/v1\/track\/.+/);
    const page = await http('GET', live.trackUrl.replace(/^https?:\/\/[^/]+/, 'http://127.0.0.1:3001'));
    expect(page.s).toBe(200);
    // The WhatsApp message only carries this link, so the page behind it must show the code.
    const shown = await http('GET', live.trackUrl.replace(/^https?:\/\/[^/]+/, 'http://127.0.0.1:3001') + '/data');
    expect(shown.b.code).toEqual({ kind: 'start', value: live.startCode });
  });

  it('nobody else can read this booking: another website customer, a logged-out visitor, or a wrong phone number', async () => {
    expect(mine(ref, STRANGER).s).toBe(404);
    expect(wpRest(null, 'GET', `/wt/v1/me/booking/${ref}`).s).toBeGreaterThanOrEqual(401);
    const forged = await signedApi('GET', 'connector/customer/booking', { query: { ref, phone: STRANGER_PHONE } });
    expect(forged.s).toBe(404);
    expect(post(ref, 'cancel', { reason: 'Changed my mind' }, STRANGER).s).toBe(404);
  });

  it('arrived and started: the end code replaces the start code', async () => {
    expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/arrived`, {})).s).toBe(200);
    expect(mine(ref).d.live.stage).toBe('arrived');
    await api(ritika, 'POST', `/partner/jobs/${id}/before-photos`, { urls: ['https://example.com/b.jpg'] });
    expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/verify-start`, { otp: sql(`select start_otp from bookings where id='${id}'`) })).s).toBe(200);
    const live = mine(ref).d.live;
    expect(live.stage).toBe('in_progress');
    expect(live.startCode).toBeNull();
    expect(live.endCode).toBe(sql(`select end_otp from bookings where id='${id}'`));
    expect(live.timeline.find((s: any) => s.key === 'in_progress').done).toBe(true);
    const told = sql(`select string_agg(type, ',' order by created_at) from notifications where data->>'bookingId'='${id}' and type like 'booking:%'`);
    for (const step of ['assigned', 'partner_on_the_way', 'arrived', 'in_progress']) expect(told).toContain(`booking:${step}`);
  });

  it('while grooming is under way the customer can no longer cancel from the website: the quote says to call the team', async () => {
    const q = wpRest(OWNER, 'GET', `/wt/v1/me/booking/${ref}/quote`);
    expect(q.s).toBe(200);
    expect(q.d.canCancel).toBe(false);
    expect(post(ref, 'cancel', { reason: 'Changed my mind' }).s).toBeGreaterThanOrEqual(400);
    expect(sql(`select status from bookings where id='${id}'`)).toBe('in_progress');
  });

  it('completed: the booking page says done, the codes and map link are gone, and a rating can be given', async () => {
    expect((await api(ritika, 'POST', `/partner/jobs/${id}/collect-payment`, { method: 'cash' })).s).toBeLessThan(300);
    const done = await api(ritika, 'PATCH', `/partner/jobs/${id}/complete`, { otp: sql(`select end_otp from bookings where id='${id}'`), checklistItems: [], afterPhotos: ['https://example.com/a.jpg'] });
    expect(done.s).toBeLessThan(300);
    const live = mine(ref).d.live;
    expect(live.stage).toBe('completed');
    expect(live.endCode).toBeNull();
    expect(live.trackUrl).toBeNull();
    expect(live.canReview).toBe(true);
    expect(live.timeline.every((s: any) => s.done)).toBe(true);
    const plug = await waitFor(async () => { const b = await pluginBooking(ref); return b?.status === 'Completed' ? b : undefined; });
    expect(plug.status).toBe('Completed'); // the website record and the app agree
  });

  it('rating the groomer on the website: stored once, counted in the groomer\'s rating, visible in the partner app and the admin panel', async () => {
    expect(post(ref, 'review', { rating: 0 }).s).toBe(400);
    expect(post(ref, 'review', { rating: 6 }).s).toBe(400);
    const r = post(ref, 'review', { rating: 5, comment: 'Lovely groom, very gentle with Bruno.' });
    expect(r.s).toBe(200);
    expect(r.d.review.rating).toBe(5);
    expect(r.d.canReview).toBe(false);
    // The groomer's rating and review count are recalculated from all their reviews (this one included).
    expect(sql(`select rating from reviews where booking_id='${id}'`)).toBe('5');
    expect(sql(`select review_count from partner_profiles where user_id='${ritikaId}'`)).toBe(sql(`select count(*) from reviews where reviewee_id='${ritikaId}' and reviewee_type='partner'`));
    expect(Number(sql(`select rating from partner_profiles where user_id='${ritikaId}'`))).toBeCloseTo(Number(sql(`select round(avg(rating)::numeric, 2) from reviews where reviewee_id='${ritikaId}' and reviewee_type='partner'`)), 2);
    // the groomer sees it in the partner app
    const mineReviews = await api(ritika, 'GET', '/partner/reviews');
    expect(JSON.stringify(mineReviews.b)).toContain('Lovely groom, very gentle with Bruno.');
    // the admin panel's partner page shows it too
    const detail = await signedApi('GET', `connector/panel/partners/${ritikaId}`);
    expect(JSON.stringify(detail.b.reviews)).toContain('Lovely groom, very gentle with Bruno.');
    // the desk's record knows the review was given
    const plug = await pluginBooking(ref);
    expect(plug.reviewAt).toBeTruthy();
    // a second rating is refused
    expect(post(ref, 'review', { rating: 1 }).s).toBeGreaterThanOrEqual(400);
    expect(mine(ref).d.live.review.rating).toBe(5);
  });
});

describe('cancelling from My account uses the app\'s rules and reaches every surface', () => {
  it('free before anyone accepts: the quote says so, a reason is required, the website, the partner app and the desk all agree', async () => {
    const { ref, id } = await newJob(4);
    const q = wpRest(OWNER, 'GET', `/wt/v1/me/booking/${ref}/quote`);
    expect(q.s).toBe(200);
    expect(q.d.canCancel).toBe(true);
    expect(q.d.fee).toBe(0);
    expect(q.d.reasons.length).toBeGreaterThan(2);
    expect(post(ref, 'cancel', { reason: '' }).s).toBe(400);
    const r = post(ref, 'cancel', { reason: q.d.reasons[0] });
    expect(r.s).toBe(200);
    expect(r.d.status).toBe('cancelled');
    expect(r.d.timeline.map((s: any) => s.key)).toEqual(['booked', 'cancelled']);
    expect(sql(`select status from bookings where id='${id}'`)).toBe('cancelled');
    // the groomers no longer see it as an open job
    expect(((await api(ritika, 'GET', '/partner/jobs/open')).b as { bookingId: string }[]).map((j) => j.bookingId)).not.toContain(id);
    // and the website's own record (what the desk and the calendar use) catches up and frees the slot
    const plug = await waitFor(async () => { const b = await pluginBooking(ref); return b?.status === 'Cancelled' ? b : undefined; });
    expect(plug.status).toBe('Cancelled');
    expect(plug.cancelledBy).toContain('Customer (website)'); // the activity log says it was done on the website, not in the app
    expect(post(ref, 'cancel', { reason: 'again' }).s).toBeGreaterThanOrEqual(400); // already cancelled
  });

  it('late, with a groomer on it: a charge is added to the next booking; the booking page, the partner app and the admin panel all show it', async () => {
    const { ref, id } = await newJob(4);
    expect((await api(ritika, 'POST', `/partner/jobs/${id}/claim`)).s).toBeLessThan(300);
    await visitIn(id, '6 hours'); // inside the free-cancel window, outside the 3-hour cut-off
    const q = wpRest(OWNER, 'GET', `/wt/v1/me/booking/${ref}/quote`);
    expect(q.d.canCancel).toBe(true);
    expect(q.d.fee).toBe(300);
    expect(q.d.feeOnNextBooking).toBe(true);
    const r = post(ref, 'cancel', { reason: q.d.reasons[0] });
    expect(r.s).toBe(200);
    expect(r.d.money.fee).toMatchObject({ amount: 300, status: 'owed' });
    expect(sql(`select amount||'|'||status from customer_fees where booking_id='${id}'`)).toBe('300.00|owed');
    // the groomer's job is no longer active in their list (it stays only as a cancelled one)
    const mineJobs = (await api(ritika, 'GET', '/partner/jobs/mine')).b as { bookingId: string; status: string }[];
    expect(mineJobs.find((j) => j.bookingId === id)?.status ?? 'cancelled').toBe('cancelled');
    // the admin panel sees the charge
    const fees = await signedApi('GET', 'connector/panel/fees');
    expect(fees.s).toBe(200);
    expect(JSON.stringify(fees.b)).toContain(ref);
  });

  it('inside 3 hours of the visit the website can still cancel (with the charge) but cannot move it: it says to call the team and changes nothing', async () => {
    const { ref, id } = await newJob(4);
    expect((await api(ritika, 'POST', `/partner/jobs/${id}/claim`)).s).toBeLessThan(300);
    await visitIn(id, '90 minutes');
    const q = wpRest(OWNER, 'GET', `/wt/v1/me/booking/${ref}/quote`);
    expect(q.d.canCancel).toBe(true);
    expect(q.d.fee).toBe(300); // cancelling late costs the same as in the app
    expect(q.d.reschedule.outcome).not.toBe('free');
    expect(q.d.rescheduleBody).toMatch(/team/i);
    const slots = await freeSlots(istDate(6));
    expect(post(ref, 'move', { date: istDate(6), start: slots[0] }).s).toBeGreaterThanOrEqual(400);
    expect(sql(`select status from bookings where id='${id}'`)).toBe('assigned'); // nothing changed
    expect(post(ref, 'cancel', { reason: q.d.reasons[0] }).s).toBe(200); // and it is cancellable with the charge
    expect(sql(`select amount||'|'||status from customer_fees where booking_id='${id}'`)).toBe('300.00|owed');
  });
});

describe('changing the time from My account', () => {
  it('moves the booking to a free slot everywhere; the same time, a taken slot or a past date are refused', async () => {
    const { ref, id, date, start } = await newJob(5);
    const d2 = istDate(6);
    const slots = await freeSlots(d2);
    const next = slots[1]!;
    expect(post(ref, 'move', { date, start }).s).toBeGreaterThanOrEqual(400); // the time it already has
    expect(post(ref, 'move', { date: istDate(-1), start: '10:00' }).s).toBeGreaterThanOrEqual(400); // yesterday
    expect(post(ref, 'move', { date: d2, start: '03:30' }).s).toBeGreaterThanOrEqual(400); // not a bookable time
    const r = post(ref, 'move', { date: d2, start: next, reason: 'Moved by the customer on the website' });
    expect(r.s).toBe(200);
    expect(istSlot(id)).toBe(`${d2} ${next}`);
    // the website's record follows: new date and time, status "Rescheduled"
    const plug = await waitFor(async () => { const b = await pluginBooking(ref); return b?.date === d2 && b?.start === next ? b : undefined; });
    expect(plug).toBeTruthy();
    expect(plug.status).toBe('Rescheduled');
    expect(JSON.stringify(plug.history)).toContain('Customer (website)');
    // a groomer who already had it is asked to confirm the new time
    const { ref: ref2, id: id2 } = await newJob(5);
    expect((await api(ritika, 'POST', `/partner/jobs/${id2}/claim`)).s).toBeLessThan(300);
    const slots2 = await freeSlots(istDate(7));
    expect(post(ref2, 'move', { date: istDate(7), start: slots2[0] }).s).toBe(200);
    expect(sql(`select reconfirm_by is not null from bookings where id='${id2}'`)).toBe('t');
  });
});

describe('saved addresses, and the "Get the app" settings', () => {
  it('keeps up to four extra addresses with a label, drops empty or invalid ones, and the desk\'s own save does not wipe them', () => {
    const body = {
      name: 'Audit Customer', email: 'audit@example.test', address: 'House 7, Gomti Nagar, Lucknow', pincode: '226010', city: 'lucknow', pets: [],
      addresses: [
        { label: 'Office', address: 'Tower B, Hazratganj, Lucknow', pincode: '226001' },
        { label: '', address: 'Parents, Aliganj', pincode: 'ab12' },
        { label: 'Empty', address: '', pincode: '226001' },
        { label: 'X', address: 'A', pincode: '226002' }, { label: 'Y', address: 'B', pincode: '226003' }, { label: 'Z', address: 'C', pincode: '226004' },
      ],
    };
    const r = wpRest(OWNER, 'POST', '/wt/v1/me/profile', body);
    expect(r.s).toBe(200);
    const a = r.d.profile.addresses;
    expect(a).toHaveLength(4);
    expect(a[0]).toMatchObject({ label: 'Office', pincode: '226001' });
    expect(a[1]).toMatchObject({ label: 'Other', pincode: '' }); // no label → "Other"; a bad pincode is dropped, the address kept
    expect(a.every((x: any) => x.address)).toBe(true);
    // the desk edits the same customer without sending addresses: they stay
    const kept = wp(`$r = wt_profile_save( '${TEST_PHONE}', array( 'name' => 'Audit Customer', 'email' => 'audit@example.test' ), 'staff' ); $p = wt_profile_get( '${TEST_PHONE}' ); echo is_wp_error( $r ) ? 'error' : count( $p['addresses'] );`);
    expect(kept).toBe('4');
    // clean up
    wpRest(OWNER, 'POST', '/wt/v1/me/profile', { ...body, addresses: [] });
  });

  it('the app store links are saved as links only, shown to customers, and hidden when empty', () => {
    const set = (a: string, i: string) => wp(`$c = wt_config(); $c['settings']['appAndroidUrl'] = '${a}'; $c['settings']['appIosUrl'] = '${i}'; $n = wt_merge_admin_config( array( 'settings' => $c['settings'] ) ); echo wp_json_encode( array( $n['settings']['appAndroidUrl'], $n['settings']['appIosUrl'] ) );`);
    expect(JSON.parse(set('https://play.google.com/store/apps/details?id=in.wagandtails.customer', 'javascript:alert(1)'))).toEqual(['https://play.google.com/store/apps/details?id=in.wagandtails.customer', '']);
    const pub = JSON.parse(wp(`echo wp_json_encode( wt_client_config( 'customer' )['settings'] );`));
    expect(pub.appAndroidUrl).toContain('play.google.com');
    expect(pub.appIosUrl).toBe('');
    expect(JSON.parse(set('', ''))).toEqual(['', '']);
    expect(JSON.parse(wp(`echo wp_json_encode( wt_client_config( 'customer' )['settings'] );`)).appAndroidUrl).toBe('');
  });
});
