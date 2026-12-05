// Website booking: "Who should come?" (any groomer, or one the customer picks). Runs against the real stack:
// the staging website, the API on :3001 and the dev database.
import {
  ADMIN, PARTNERS, SITE, api, cleanupAuditBookings, freeSlots, http, istDate, jobByRef, login, preflight, resetWorld, sql, userId, waitFor, websiteBooking,
} from './helpers';

jest.setTimeout(300_000);

let admin = '', ritika = '', aman = '';
let ritikaId = '';

const openIds = async (token: string) => ((await api(token, 'GET', '/partner/jobs/open')).b as { bookingId: string }[]).map((j) => j.bookingId);
async function newJob(days: number, extra: Record<string, unknown> = {}) {
  const date = istDate(days);
  const start = (await freeSlots(date))[0]!;
  const ref = websiteBooking(date, start, extra);
  const job = await waitFor(() => (jobByRef(ref).id ? jobByRef(ref) : undefined));
  return { ref, id: job!.id, date, start };
}

beforeAll(async () => {
  await preflight();
  resetWorld();
  admin = await login(ADMIN.email, ADMIN.password);
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  aman = await login(PARTNERS.aman.email, PARTNERS.aman.password);
  ritikaId = userId(PARTNERS.ritika.phone);
  await api(admin, 'POST', '/admin/wp/sync');
}, 300_000);
afterAll(() => { try { cleanupAuditBookings(); } catch { /* best effort */ } });

describe('the groomers a website customer may pick', () => {
  it('lists those free at the chosen time, with short names and no contact details', async () => {
    const date = istDate(3);
    const start = (await freeSlots(date))[0]!;
    const r = await http('GET', `${SITE}/wt/v1/partners?city=lucknow&petType=Dog&date=${date}&start=${start}`);
    expect(r.s).toBe(200);
    const list = r.b.partners as { id: string; name: string; rating: number; jobs: number; distanceKm: number | null }[];
    expect(list.map((p) => p.id)).toContain(ritikaId);
    for (const p of list) {
      expect(Object.keys(p).sort()).toEqual(['distanceKm', 'id', 'jobs', 'name', 'rating']);
      expect(p.name).toMatch(/^[^\s]+( [A-Z]\.)?$/); // first name and last initial only
    }
    expect(JSON.stringify(r.b)).not.toMatch(/\+?91\d{10}|@/);
  });

  it('a groomer who is busy around that time is left out', async () => {
    const { id, date, start } = await newJob(4);
    const free = await http('GET', `${SITE}/wt/v1/partners?city=lucknow&petType=Dog&date=${date}&start=${start}`);
    expect((free.b.partners as { id: string }[]).map((p) => p.id)).toContain(ritikaId);
    // Ritika takes a booking at that time: she is no longer free then (the list keeps a minute's answer, so ask for another time next door)
    expect((await api(ritika, 'POST', `/partner/jobs/${id}/claim`)).s).toBeLessThan(300);
    const hhmm = (n: number) => { const [h, m] = start.split(':').map(Number); const t = h! * 60 + m! + n; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
    const busy = await http('GET', `${SITE}/wt/v1/partners?city=lucknow&petType=Dog&date=${date}&start=${hhmm(30)}`);
    expect((busy.b.partners as { id: string }[]).map((p) => p.id)).not.toContain(ritikaId);
  });

  it('asks for nothing odd: an unknown city or a bad date gives an empty list', async () => {
    expect((await http('GET', `${SITE}/wt/v1/partners?city=nowhere&petType=Dog&date=${istDate(3)}&start=10:00`)).b.partners).toEqual([]);
    expect((await http('GET', `${SITE}/wt/v1/partners?city=lucknow&petType=Dog&date=tomorrow&start=10:00`)).b.partners).toEqual([]);
  });
});

describe('a website booking with a chosen groomer', () => {
  it('goes to that groomer first: nobody else sees it, and the desk can tell who was chosen', async () => {
    const { ref, id } = await newJob(5, { wantPartner: ritikaId, wantName: 'Ritika S.' });
    expect(sql(`select assignment_mode||'|'||requested_partner_id from bookings where id='${id}'`)).toBe(`specific|${ritikaId}`);
    expect(await openIds(ritika)).toContain(id);
    expect(await openIds(aman)).not.toContain(id);
    expect(Number(sql(`select count(*) from booking_status_history where booking_id='${id}' and note like '%The customer chose%'`))).toBe(1);
    expect(jobByRef(ref).status).toBe('needs_partner');
  });

  it('if the chosen groomer does not answer: it goes to every groomer and the desk is told', async () => {
    const { ref, id } = await newJob(6, { wantPartner: ritikaId, wantName: 'Ritika S.' });
    sql(`update bookings set request_expires_at=now()-interval '1 minute' where id='${id}'`);
    expect(await waitFor(() => sql(`select assignment_mode from bookings where id='${id}'`) === 'any' || undefined, 100_000, 3000)).toBeTruthy();
    expect(await waitFor(() => jobByRef(ref).flag === 'chosen_unavailable' || undefined, 30_000, 2000)).toBeTruthy();
    expect(await openIds(aman)).toContain(id);
    // someone takes it: the note on the desk card clears itself
    expect((await api(aman, 'POST', `/partner/jobs/${id}/claim`)).s).toBeLessThan(300);
    expect(jobByRef(ref).flag).toBe('');
  }, 200_000);

  it('a pick that cannot be used (unknown groomer, or nonsense) is treated as "any groomer"', async () => {
    const a = await newJob(7, { wantPartner: '00000000-0000-4000-8000-000000000001', wantName: 'Someone' });
    expect(sql(`select assignment_mode from bookings where id='${a.id}'`)).toBe('any');
    expect(Number(sql(`select count(*) from booking_status_history where booking_id='${a.id}' and note like '%could not take it%'`))).toBe(1);
    expect(await openIds(aman)).toContain(a.id);
    const b = await newJob(8, { wantPartner: 'not-an-id', wantName: 'x' });
    expect(sql(`select assignment_mode from bookings where id='${b.id}'`)).toBe('any');
    expect(sql(`select count(*) from booking_status_history where booking_id='${b.id}' and note like '%could not take it%'`)).toBe('0');
  });

  it('if the chosen groomer later withdraws, a website booking still goes straight to everyone', async () => {
    const { ref, id } = await newJob(9, { wantPartner: ritikaId, wantName: 'Ritika S.' });
    expect((await api(ritika, 'POST', `/partner/jobs/${id}/claim`)).s).toBeLessThan(300);
    expect((await api(ritika, 'POST', `/partner/jobs/${id}/release`, { reason: 'vehicle_breakdown' })).s).toBe(200);
    expect(sql(`select status||'|'||coalesce(withdraw_choice,'')||'|'||assignment_mode from bookings where id='${id}'`)).toBe('needs_partner||any');
    expect(await openIds(aman)).toContain(id);
    expect(jobByRef(ref).flag).toBe('released');
  });
});
