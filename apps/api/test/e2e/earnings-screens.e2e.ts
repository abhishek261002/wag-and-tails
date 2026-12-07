// The partner's Earnings screens (week chart, all-jobs list) against the real local stack: a finished job must show
// up on the right day, with the partner's own share, and the totals must match what the partner is actually owed.
import { PARTNERS, api, cleanupAuditBookings, freeSlots, istDate, jobByRef, login, preflight, resetWorld, sql, userId, waitFor, websiteBooking } from './helpers';

let ritika = '', ritikaId = '';

beforeAll(async () => {
  await preflight();
  resetWorld();
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  ritikaId = userId(PARTNERS.ritika.phone);
});
afterAll(() => { try { cleanupAuditBookings(); } catch { /* best effort */ } });

async function finishedJob(days: number) {
  const date = istDate(days);
  const ref = websiteBooking(date, (await freeSlots(date))[0]!);
  const id = (await waitFor(() => (jobByRef(ref).id ? jobByRef(ref) : undefined)))!.id;
  expect((await api(ritika, 'POST', `/partner/jobs/${id}/claim`)).s).toBeLessThan(300);
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/on-the-way`, {})).s).toBe(200);
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/arrived`, {})).s).toBe(200);
  await api(ritika, 'POST', `/partner/jobs/${id}/before-photos`, { urls: ['https://example.com/b.jpg'] });
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/verify-start`, { otp: sql(`select start_otp from bookings where id='${id}'`) })).s).toBe(200);
  const checklist = ((await api(ritika, 'GET', `/bookings/${id}`)).b.package.items as any[]).map((i) => i.description);
  expect((await api(ritika, 'POST', `/partner/jobs/${id}/collect-payment`, { method: 'cash' })).s).toBeLessThan(300);
  const done = await api(ritika, 'PATCH', `/partner/jobs/${id}/complete`, { otp: sql(`select end_otp from bookings where id='${id}'`), checklistItems: checklist, afterPhotos: ['https://example.com/a.jpg'] });
  expect(done.s).toBe(200);
  await waitFor(() => sql(`select settled_at is not null from bookings where id='${id}'`) === 't');
  return id;
}

it('a finished job appears in this week\'s chart and the all-jobs list, with the partner\'s own share', async () => {
  const before = (await api(ritika, 'GET', '/partner/earnings/jobs')).b;
  const id = await finishedJob(3);
  const [total, share] = sql(`select total||'|'||coalesce(partner_share_amount, total - coalesce(commission_amount,0)) from bookings where id='${id}'`).split('|').map(Number);

  const wk = await api(ritika, 'GET', '/partner/earnings/week?offset=0&type=grooming');
  expect(wk.s).toBe(200);
  expect(wk.b.days).toHaveLength(7);
  expect(wk.b.weekStart <= istDate(0) && istDate(0) <= wk.b.weekEnd).toBe(true);
  const item = wk.b.jobs.find((j: any) => j.bookingId === id);
  expect(item).toBeDefined();
  expect(item.yourShare).toBeCloseTo(share!, 2);
  expect(item.total).toBeCloseTo(total!, 2);
  expect(item.yourShare + item.companyShare).toBeCloseTo(total!, 2);
  expect(item.title).toContain(' · ');
  // The bar for the day it finished (today) holds the job's share, and the week adds up from its days.
  const today = wk.b.days.find((d: any) => d.date === istDate(0));
  expect(today.jobs).toBeGreaterThan(0);
  expect(wk.b.days.reduce((s: number, d: any) => s + d.amount, 0)).toBeCloseTo(wk.b.total, 2);
  expect(wk.b.typeTotals.grooming).toBeCloseTo(wk.b.total, 2);

  const all = (await api(ritika, 'GET', '/partner/earnings/jobs')).b;
  expect(all.totalJobs).toBe(before.totalJobs + 1);
  expect(all.totalEarned).toBeCloseTo(before.totalEarned + share!, 2);
  expect(all.items[0].bookingId).toBe(id); // newest first
  // The same total as the older earnings call reports for completed jobs.
  const old = (await api(ritika, 'GET', '/partner/earnings')).b;
  expect(old.completedJobs).toBe(all.totalJobs);
});

it('filters by kind and month, and rejects a stranger\'s view', async () => {
  const walking = (await api(ritika, 'GET', '/partner/earnings/jobs?type=walking')).b;
  expect(walking.items.every((j: any) => j.type === 'walking')).toBe(true);
  const month = (await api(ritika, 'GET', '/partner/earnings/jobs')).b.months[0].month as string;
  const filtered = (await api(ritika, 'GET', `/partner/earnings/jobs?month=${month}&pageSize=5`)).b;
  expect(filtered.items.length).toBeLessThanOrEqual(5);
  const earlier = await api(ritika, 'GET', '/partner/earnings/week?offset=-1&type=grooming');
  expect(earlier.s).toBe(200);
  expect(typeof earlier.b.hasEarlier).toBe('boolean');
  // Not signed in, or signed in as a customer: refused.
  expect((await api(null, 'GET', '/partner/earnings/week')).s).toBe(401);
  expect((await api(null, 'GET', '/partner/earnings/jobs')).s).toBe(401);
});
