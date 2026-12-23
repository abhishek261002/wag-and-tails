// The live website's own features (groomer list with WhatsApp leads, call log, leads, ratings) working together with the apps:
// a booking has an app partner OR one of the website's own groomers, never both, and a customer is asked for a rating once.
import {
  ADMIN, PARTNERS, TEST_PHONE, api, cleanupAuditBookings, freeSlots, istDate, jobByRef, login, pluginBooking, preflight, resetWorld,
  signedApi, sql, userId, waitFor, websiteBooking, wp, wpRest,
} from './helpers';

jest.setTimeout(300_000);
const OWNER = 'e2e_web_customer';
const DESK = 'e2e_desk_admin';
let ritika = '', admin = '', ritikaId = '', gid = '';
const desk = (method: string, route: string, body?: Record<string, string | number>) =>
  method === 'GET' ? wpRest(DESK, method, route, undefined, body as Record<string, string>) : wpRest(DESK, method, route, body);
const col = (id: string, c: string) => sql(`select coalesce(${c}::text,'') from bookings where id='${id}'`);
let slotN = 0;
async function newJob(days = 4) {
  const date = istDate(days);
  const start = (await freeSlots(date))[slotN++ % 2]!;
  const ref = websiteBooking(date, start);
  const job = await waitFor(() => (jobByRef(ref).id ? jobByRef(ref) : undefined));
  return { ref, id: job!.id };
}
const openJobs = async () => { const r = await api(ritika, 'GET', '/partner/jobs/open'); return JSON.stringify(r.b); };

beforeAll(async () => {
  await preflight();
  resetWorld();
  wp(`$u = get_user_by( 'login', '${DESK}' ); if ( ! $u ) { wp_insert_user( array( 'user_login' => '${DESK}', 'user_pass' => wp_generate_password(), 'user_email' => '${DESK}@example.test', 'display_name' => 'Desk Admin', 'role' => 'administrator' ) ); }`);
  wp(`$u = get_user_by( 'login', '${OWNER}' ); if ( ! $u ) { $id = wp_insert_user( array( 'user_login' => '${OWNER}', 'user_pass' => wp_generate_password(), 'user_email' => '${OWNER}@example.test', 'display_name' => 'Audit Customer', 'role' => 'subscriber' ) ); update_user_meta( $id, 'wt_phone', '${TEST_PHONE}' ); }`);
  admin = await login(ADMIN.email, ADMIN.password);
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  ritikaId = userId(PARTNERS.ritika.phone);
  await api(admin, 'POST', '/admin/wp/sync');
  const g = desk('POST', '/wt/v1/desk/groomers', { name: 'Audit Groomer', phone: '9123400090', city: 'lucknow', pincode: '226010', lat: 26.86, lng: 80.98, radius: 10 });
  expect(g.s).toBe(200);
  gid = g.d.groomer.id;
}, 200_000);
afterAll(() => {
  try { wp(`foreach ( wt_rec_list( 'groomer', array( 'phone' => '9123400090' ), 'id ASC', 10 ) as $g ) { wt_rec_delete( 'groomer', $g['id'] ); } foreach ( array( 'lead', 'call' ) as $t ) { foreach ( wt_rec_list( $t, array( 'phone' => '9123400091' ), 'id ASC', 50 ) as $r ) { wt_rec_delete( $t, $r['id'] ); } } require_once ABSPATH . 'wp-admin/includes/user.php'; $u = get_user_by( 'login', '${DESK}' ); if ( $u ) { wp_delete_user( $u->ID ); }`); } catch { /* best effort */ }
  try { cleanupAuditBookings(); } catch { /* best effort */ }
});

describe('our own groomer (WhatsApp) and app partners', () => {
  let ref = '', id = '';

  it('the desk sees the groomer suggested, and assigning takes the job away from partners at once', async () => {
    ({ ref, id } = await newJob());
    const s = desk('GET', '/wt/v1/desk/groomers/suggest', { ref });
    expect(s.d.list.find((g: any) => g.id === gid)).toMatchObject({ inRange: true, active: true });
    expect(await openJobs()).toContain(id);
    const r = desk('POST', '/wt/v1/desk/groomers/assign', { ref, groomerId: gid });
    expect(r.s).toBe(200);
    expect(r.d.booking.groomerName).toBe('Audit Groomer');
    expect(col(id, 'desk_groomer')).toBe('Audit Groomer'); // no waiting for a queue
    expect(await openJobs()).not.toContain(id);
    const claim = await api(ritika, 'POST', `/partner/jobs/${id}/claim`);
    expect(claim.s).toBe(409);
    expect(col(id, 'partner_id')).toBe('');
  });

  it('the desk cannot add an app partner on top, on the website or directly at the API', async () => {
    expect(desk('POST', '/wt/v1/desk/apps/assign', { ref, partnerId: ritikaId }).s).toBe(409);
    expect((await signedApi('POST', 'connector/desk/assign', { body: { ref, partnerId: ritikaId, by: 'x' } })).s).toBe(409);
  });

  it('the customer sees the groomer as confirmed, without team details', async () => {
    const r = wpRest(OWNER, 'GET', `/wt/v1/me/booking/${ref}`);
    expect(r.d.live.stage).toBe('assigned');
    expect(r.d.live.partner.name).toBe('Audit Groomer');
    expect(JSON.stringify(r.d)).not.toContain('9123400090');
    expect(r.d.booking.groomerLog).toBeUndefined();
  });

  it('later website messages keep it that way, and "No groomer yet" does not list it', async () => {
    await waitFor(() => (sql(`select count(*) from wp_outbox where booking_id='${id}' and done_at is null and failed_at is null`) === '0' ? true : undefined));
    await signedApi('POST', 'connector/events', { body: { type: 'booking', ref, op: 'update' } });
    expect(col(id, 'desk_groomer')).toBe('Audit Groomer');
    const l = desk('GET', '/wt/v1/desk/bookings', { filter: 'nogroomer', city: 'all', q: '' });
    expect(l.d.list.map((b: any) => b.id)).not.toContain(ref);
  });

  it('removing them offers the job to partners again, and then the website cannot add its own groomer', async () => {
    expect(desk('POST', '/wt/v1/desk/groomers/assign', { ref, groomerId: '' }).s).toBe(200);
    expect(col(id, 'desk_groomer')).toBe('');
    expect(await openJobs()).toContain(id);
    expect((await api(ritika, 'POST', `/partner/jobs/${id}/claim`)).s).toBeLessThan(300);
    const r = desk('POST', '/wt/v1/desk/groomers/assign', { ref, groomerId: gid }); // straight away: the website may not know yet
    expect(r.s).toBe(409);
    expect((await pluginBooking(ref)).groomerId).toBeFalsy();
  });

  it('a partner and the desk going for the same job at the same moment: exactly one gets it', async () => {
    for (let i = 0; i < 3; i++) {
      const j = await newJob(5 + i);
      const [a, b] = await Promise.all([
        api(ritika, 'POST', `/partner/jobs/${j.id}/claim`),
        signedApi('POST', 'connector/desk/groomer', { body: { ref: j.ref, name: 'Audit Groomer' } }),
      ]);
      expect([a.s < 300, b.s < 300].filter(Boolean)).toHaveLength(1);
      expect((col(j.id, 'partner_id') !== '') !== (col(j.id, 'desk_groomer') !== '')).toBe(true);
    }
  });

  it('a groomer set while the apps were unreachable still arrives with the next website message', async () => {
    const j = await newJob(6);
    wp(`$b = wt_rec_get( 'booking', '${j.ref}' ); $b['groomerId'] = '${gid}'; $b['groomerName'] = 'Audit Groomer'; wt_rec_save( 'booking', $b );`);
    expect(await waitFor(() => col(j.id, 'desk_groomer') || undefined)).toBe('Audit Groomer');
    expect(desk('POST', `/wt/v1/desk/bookings/${j.ref}`, { action: 'complete', payMode: 'Cash' }).s).toBeLessThan(500);
  });
});

describe('editing at the desk reaches the partner', () => {
  it('a corrected breed and note show on the job', async () => {
    const j = await newJob(7);
    wp(`$b = wt_rec_get( 'booking', '${j.ref}' ); $b['breed'] = 'Beagle'; $b['petName'] = 'Bruno'; $b['detailLog'] = array( array( 'at' => 'now', 'by' => 'Desk' ) ); wt_rec_save( 'booking', $b );`);
    expect(await waitFor(() => (col(j.id, 'pet_breed') === 'Beagle' ? 'ok' : undefined))).toBe('ok');
    expect(col(j.id, 'pet_name')).toBe('Bruno');
  });
});

describe('one rating, whichever way it is given', () => {
  async function finished(days: number) {
    const j = await newJob(days);
    expect((await api(ritika, 'POST', `/partner/jobs/${j.id}/claim`)).s).toBeLessThan(300);
    await waitFor(async () => ((await pluginBooking(j.ref)).job?.partner ? true : undefined));
    for (const p of ['on-the-way', 'arrived']) expect((await api(ritika, 'PATCH', `/partner/jobs/${j.id}/${p}`, {})).s).toBe(200);
    await api(ritika, 'POST', `/partner/jobs/${j.id}/before-photos`, { urls: ['https://example.com/b.jpg'] });
    await api(ritika, 'PATCH', `/partner/jobs/${j.id}/verify-start`, { otp: col(j.id, 'start_otp') });
    await api(ritika, 'POST', `/partner/jobs/${j.id}/collect-payment`, { method: 'cash' });
    expect((await api(ritika, 'PATCH', `/partner/jobs/${j.id}/complete`, { otp: col(j.id, 'end_otp'), checklistItems: [], afterPhotos: ['https://example.com/a.jpg'] })).s).toBeLessThan(300);
    await waitFor(async () => ((await pluginBooking(j.ref)).status === 'Completed' ? true : undefined));
    return j;
  }
  it('"Rate this groom" also counts for the partner', async () => {
    const j = await finished(8);
    expect(wpRest(OWNER, 'POST', `/wt/v1/me/bookings/${j.ref}/feedback`, { rating: 5, remark: 'Lovely groom' }).s).toBe(200);
    const live = wpRest(OWNER, 'GET', `/wt/v1/me/booking/${j.ref}`).d;
    expect(live.live.review.rating).toBe(5);
    expect(live.live.canReview).toBe(false);
  });
  it('the rating on the live booking page also shows at the desk', async () => {
    const j = await finished(9);
    expect(wpRest(OWNER, 'POST', `/wt/v1/me/booking/${j.ref}/review`, { rating: 4, comment: 'Good' }).s).toBe(200);
    expect((await pluginBooking(j.ref)).feedback).toMatchObject({ rating: 4, remark: 'Good' });
  });
});

describe('calls and leads', () => {
  it('a lead can be added, called and listed, and is erased with the customer account', async () => {
    const l = desk('POST', '/wt/v1/desk/leads', { name: 'Lead Person', phone: '9123400091', city: 'lucknow', source: 'Google Ads', firstRemark: 'Wants a price', nextCall: `${istDate(1)} 11:00` });
    expect(l.s).toBe(200);
    expect(desk('POST', '/wt/v1/desk/calls', { target: 'lead', ref: l.d.lead.id, remark: 'Called back', outcome: 'Interested' }).s).toBe(200);
    expect(JSON.stringify(desk('GET', '/wt/v1/desk/leads', { status: 'all' }).d)).toContain('9123400091');
    expect(wpRest(OWNER, 'GET', '/wt/v1/desk/leads').s).toBe(403);
    wp(`wt_customer_erase( '9123400091' );`);
    expect(wp(`echo count( wt_rec_list( 'lead', array( 'phone' => '9123400091' ), 'id ASC', 50 ) ) + count( wt_rec_list( 'call', array( 'phone' => '9123400091' ), 'id ASC', 50 ) );`)).toBe('0');
  });
});
