// Client reports of 30 Nov 2026, run against the real local stack (API + staging WordPress):
//  - after the start code the groomer must get the service checklist (the job must carry its package's services);
//  - coupons, reward points and desk discounts must not reduce the groomer's pay.
import { PARTNERS, api, cleanupAuditBookings, freeSlots, istDate, jobByRef, login, preflight, resetWorld, sql, userId, waitFor, websiteBooking, wp } from './helpers';

let ritika = '', ritikaId = '';

const money = (id: string) => {
  const [total, discount, fee, share] = sql(`select total||'|'||discount||'|'||coalesce(commission_amount,0)||'|'||coalesce(partner_share_amount,0) from bookings where id='${id}'`).split('|').map(Number);
  return { total: total!, discount: discount!, fee: fee!, share: share! };
};
const ledgerFor = (id: string) => Number(sql(`select coalesce(sum(amount),0) from partner_ledger_entries where booking_id='${id}'`));
const payoutFor = (id: string) => Number(sql(`select coalesce(sum(net_amount),0) from payouts where booking_id='${id}'`));
const dues = () => Number(sql(`select coalesce(sum(amount),0) from partner_ledger_entries where partner_id='${ritikaId}'`));

async function websiteJob(days: number, extra: Record<string, unknown> = {}) {
  const date = istDate(days);
  const ref = websiteBooking(date, (await freeSlots(date))[0]!, extra);
  const job = await waitFor(() => (jobByRef(ref).id ? jobByRef(ref) : undefined));
  return { ref, id: job!.id };
}

/** Claim, travel, before-photo and start code; leaves the job in progress. */
async function start(id: string) {
  expect((await api(ritika, 'POST', `/partner/jobs/${id}/claim`)).s).toBeLessThan(300);
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/on-the-way`, {})).s).toBe(200);
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/arrived`, {})).s).toBe(200);
  await api(ritika, 'POST', `/partner/jobs/${id}/before-photos`, { urls: ['https://example.com/b.jpg'] });
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/verify-start`, { otp: sql(`select start_otp from bookings where id='${id}'`) })).s).toBe(200);
}

/** Collect the cash and finish with every checklist item ticked. */
async function finish(id: string, checklist: string[]) {
  expect((await api(ritika, 'POST', `/partner/jobs/${id}/collect-payment`, { method: 'cash' })).s).toBeLessThan(300);
  const done = await api(ritika, 'PATCH', `/partner/jobs/${id}/complete`, { otp: sql(`select end_otp from bookings where id='${id}'`), checklistItems: checklist, afterPhotos: ['https://example.com/a.jpg'] });
  expect(done.s).toBe(200);
  await waitFor(() => sql(`select settled_at is not null from bookings where id='${id}'`) === 't');
}

beforeAll(async () => {
  await preflight();
  resetWorld();
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  ritikaId = userId(PARTNERS.ritika.phone);
});
afterAll(() => { try { cleanupAuditBookings(); } catch { /* best effort */ } });

it('a coupon booking: the checklist arrives with the job, and the groomer is paid on the full price', async () => {
  const { id } = await websiteJob(3, { coupon: 'PAMPER' });
  await start(id);

  const job = await api(ritika, 'GET', `/bookings/${id}`);
  expect(job.s).toBe(200);
  expect(job.b.status).toBe('in_progress');
  const checklist: string[] = (job.b.package?.items ?? []).map((i: any) => i.description);
  expect(checklist.length).toBeGreaterThan(0);

  const { total, discount } = money(id);
  const value = total + discount;
  expect(discount).toBeGreaterThan(0);
  const share = Math.round(value * 80) / 100;
  expect(Number(job.b.partnerShareAmount)).toBeCloseTo(share, 2);
  const mine = (await api(ritika, 'GET', '/partner/jobs/mine')).b.find((j: any) => j.bookingId === id);
  expect(mine.partnerPayout).toBe(Math.round(share)); // job cards show whole rupees

  const owedBefore = dues();
  await finish(id, checklist);
  expect(money(id).share).toBeCloseTo(share, 2);
  // Cash: the groomer holds the discounted total and keeps the full-price share, so owes only the rest.
  expect(ledgerFor(id)).toBeCloseTo(total - share, 2);
  expect(dues() - owedBefore).toBeCloseTo(total - share, 2);
  expect(payoutFor(id)).toBe(0);
});

it('a desk discount bigger than the fee: Wag & Tails owes the groomer the difference', async () => {
  const { ref, id } = await websiteJob(4);
  // The desk's own "give a discount" step, as the website panel runs it.
  const given = wp(`wp_set_current_user( 1 ); echo wp_json_encode( wt_desk_action( '${ref}', array( 'action' => 'discount', 'kind' => 'pct', 'value' => 50, 'reason' => 'audit goodwill' ) ) );`);
  expect(given).not.toContain('"errors"');
  // The server must count the desk's discount, not just the lower price.
  await waitFor(() => money(id).discount > 0);
  const { total, discount } = money(id);
  expect(Math.abs(discount - total)).toBeLessThanOrEqual(1); // half off, to the rupee
  const share = Math.round((total + discount) * 80) / 100;

  await start(id);
  const checklist = ((await api(ritika, 'GET', `/bookings/${id}`)).b.package.items as any[]).map((i) => i.description);
  const owedBefore = dues();
  await finish(id, checklist);

  expect(money(id).share).toBeCloseTo(share, 2);
  const shortfall = share - total;
  const takenFromDues = Math.min(Math.max(0, owedBefore), shortfall);
  expect(ledgerFor(id)).toBeCloseTo(-takenFromDues, 2);
  expect(payoutFor(id)).toBeCloseTo(shortfall - takenFromDues, 2);

  const earnings = (await api(ritika, 'GET', '/partner/earnings')).b;
  expect(earnings.discountsCovered).toBeGreaterThanOrEqual(discount);
  expect(earnings.yourShare + earnings.companyShare).toBeCloseTo(earnings.totalCollected, 2);
});
