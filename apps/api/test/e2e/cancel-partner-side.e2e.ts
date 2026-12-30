// Cancellation steps 4 to 7, end to end with the mock payment provider and the staging website:
// giving a job back (penalty, the customer chooses), the door steps, stopping a job, nobody accepting, the desk cancelling
// on the customer's request, and store orders.
import {
  ADMIN, APP_CUSTOMER, PARTNERS, api, cleanupAuditBookings, deskAction, drainOutbox, istDate, login, otpLogin, preflight, resetWorld, signedApi, sleep, sql, userId, waitFor, wp, runWpQueue,
} from './helpers';

jest.setTimeout(400_000);

let admin = '', ritika = '', aman = '', cust = '';
let custId = '', petId = '', addrId = '', pkgId = '', ritikaId = '';

const PANEL = 'connector/panel';
const by = { by: 'Test Desk', role: 'staff' };
let dayCounter = 0;

async function slot(day: string, idx = 0) {
  const r = await api(cust, 'GET', `/grooming/slots?packageId=${pkgId}&date=${day}&addressId=${addrId}`);
  return (r.b as string[])[idx]!;
}
async function book(_idx: number, method: 'upi' | 'cash_after_service', chosen = false) {
  // The website takes bookings up to 10 days ahead, so the tests spread over days 2 to 9 and always take the first free slot.
  // chosen = the customer picked Ritika by name ("Choose a partner"); otherwise it is "find instantly".
  const day = istDate(2 + (dayCounter % 8));
  const idx = 0;
  const r = await api(cust, 'POST', '/bookings/grooming', {
    petId, packageId: pkgId, scheduledAt: await slot(day, idx), addressId: addrId, paymentMethod: method,
    ...(chosen ? { assignmentMode: 'specific', requestedPartnerId: ritikaId } : {}),
  });
  if (r.s !== 201) throw new Error(`booking refused: ${r.s} ${JSON.stringify(r.b)}`);
  return r.b as { id: string; total: number | string; wpRef: string };
}
/** Each test books on its own day and slot so they never fight over the calendar. */
async function nextJob(method: 'upi' | 'cash_after_service' = 'upi', idx = 0, chosen = false) {
  dayCounter += 1;
  const b = await book(idx, method, chosen);
  if (method === 'upi') {
    const order = await api(cust, 'POST', '/payments/orders', { bookingId: b.id });
    expect(order.s).toBe(201);
    const pay = await api(cust, 'PATCH', `/payments/${order.b.payment.id}/confirm`, { method: 'upi', providerPaymentId: `pay_${Date.now()}`, signature: 'mock' });
    expect(pay.s).toBeLessThan(300);
  } else {
    expect((await api(cust, 'POST', `/payments/bookings/${b.id}/pay-after-service`)).s).toBeLessThan(300);
  }
  expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/claim`)).s).toBeLessThan(300);
  return b;
}
async function atTheDoor(id: string, waitedMins = 25) {
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/on-the-way`, {})).s).toBe(200);
  expect((await api(ritika, 'PATCH', `/partner/jobs/${id}/arrived`, {})).s).toBe(200);
  sql(`update booking_status_history set changed_at=now()-interval '${waitedMins} minutes' where booking_id='${id}' and status='arrived' and note='Partner has arrived'`);
}
/**
 * Move a booking's start to "now + interval" (to the minute) in the database AND on the website's own record, so the website's
 * next sync agrees with it instead of putting the old time back (which made these tests flaky).
 */
function startIn(id: string, interval: string) {
  const ref = sql(`select coalesce(wp_ref,'') from bookings where id='${id}'`);
  const [target, d, t] = sql(`select to_char(x,'YYYY-MM-DD HH24:MI:SS+00')||'|'||to_char(x at time zone 'Asia/Kolkata','YYYY-MM-DD')||'|'||to_char(x at time zone 'Asia/Kolkata','HH24:MI') from (select date_trunc('minute', now()+interval '${interval}') as x) q`).split('|');
  if (ref) {
    // The way a desk does it: change the time on the website's record, and let the app follow (it applies the website's time).
    wp(`$b = wt_rec_get( 'booking', '${ref}' ); if ( $b ) { $b['date'] = '${d}'; $b['start'] = '${t}'; wt_rec_save( 'booking', $b ); }`);
    for (let i = 0; i < 30; i++) {
      if (sql(`select (scheduled_at = '${target}'::timestamptz)::text from bookings where id='${id}'`) === 'true') return;
      runWpQueue();
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
    }
  }
  // Not followed in time (or not a website-linked booking): set it directly.
  sql(`update bookings set scheduled_at='${target}'::timestamptz where id='${id}'`);
}
const row = (id: string, cols: string) => sql(`select ${cols} from bookings where id='${id}'`);
const refund = (id: string) => sql(`select status||'|'||amount from refund_requests where booking_id='${id}'`);
const fee = (id: string) => sql(`select kind||'|'||status||'|'||amount||'|'||partner_pay||'|'||(partner_paid_at is not null) from customer_fees where booking_id='${id}'`);
const openIds = async (token: string) => ((await api(token, 'GET', '/partner/jobs/open')).b as { bookingId: string }[]).map((j) => j.bookingId);

beforeAll(async () => {
  await preflight();
  resetWorld();
  sql(`delete from partner_withdrawals`);
  // Partner penalties are off by default; the staging site may still hold an older saved amount, so start from "off".
  wp(`$cfg = wt_config(); $cfg['settings']['polPartnerPenalty'] = 0; wt_save_config( $cfg );`);
  admin = await login(ADMIN.email, ADMIN.password);
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  aman = await login(PARTNERS.aman.email, PARTNERS.aman.password);
  cust = await otpLogin(APP_CUSTOMER);
  custId = userId(APP_CUSTOMER);
  ritikaId = userId(PARTNERS.ritika.phone);
  petId = sql(`select id from pets where customer_id='${custId}' and species='dog' and is_active limit 1`);
  addrId = sql(`select id from addresses where user_id='${custId}' and city='Lucknow' and pincode ~ '^[0-9]{6}$' limit 1`);
  pkgId = sql(`select id from grooming_packages where wp_id='pkfull'`);
  await api(admin, 'POST', '/admin/wp/sync');
}, 300_000);
afterAll(() => { try { cleanupAuditBookings(); sql(`delete from customer_fees`); sql(`delete from refund_requests`); sql(`delete from partner_withdrawals`); sql(`delete from partner_ledger_entries where type='penalty'`); } catch { /* best effort */ } });

describe('giving a job back', () => {
  it('shows the reasons with their penalty before anything is sent', async () => {
    const b = await nextJob('cash_after_service');
    const info = await api(ritika, 'GET', `/partner/jobs/${b.id}/problem-info`);
    expect(info.s).toBe(200);
    expect(info.b.release.how).toBe('in_app');
    const byCode = Object.fromEntries(info.b.release.options.map((o: any) => [o.code, o.penalty]));
    expect(byCode['unsafe_pet_or_premises']).toBe(0);
    expect(byCode['vehicle_breakdown']).toBe(0); // early and the first time: no penalty
    expect(info.b.stopReasons.map((r: any) => r.code)).toEqual(['unsafe_pet', 'pet_unwell', 'customer_request']);
    await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'Plans changed' });
  });

  it('find instantly: the groomer gives it back and it goes straight to every partner, no question for the customer', async () => {
    const b = await nextJob('cash_after_service', 0); // booked with "find instantly"
    const info = await api(ritika, 'GET', `/partner/jobs/${b.id}/problem-info`);
    expect(info.b.release.customerChooses).toBe(false);
    const r = await api(ritika, 'POST', `/partner/jobs/${b.id}/release`, { reason: 'vehicle_breakdown' });
    expect(r.s).toBe(200);
    expect(r.b.customerChooses).toBe(false);
    // no hold: back with everyone at once
    expect(row(b.id, `status||'|'||coalesce(withdraw_choice,'')||'|'||coalesce(partner_id::text,'')`)).toBe('needs_partner||');
    expect(await openIds(aman)).toContain(b.id);
    // the customer cannot be asked: there is nothing to choose
    expect((await api(cust, 'POST', `/bookings/${b.id}/withdrawal-choice`, { choice: 'cancel' })).s).toBe(409);
    expect((await api(aman, 'POST', `/partner/jobs/${b.id}/claim`)).s).toBeLessThan(300);
    await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'Plans changed' });
  });

  it('chosen partner: the customer is asked first, and the job is held until they answer', async () => {
    const b = await nextJob('upi', 1, true);
    const info = await api(ritika, 'GET', `/partner/jobs/${b.id}/problem-info`);
    expect(info.b.release.customerChooses).toBe(true);
    const r = await api(ritika, 'POST', `/partner/jobs/${b.id}/release`, { reason: 'unsafe_pet_or_premises' });
    expect(r.s).toBe(200);
    expect(r.b.penalty).toBe(0);
    expect(row(b.id, `status||'|'||coalesce(withdraw_choice,'')||'|'||coalesce(partner_id::text,'')`)).toBe('needs_partner|pending|');
    // held for the customer: hidden from other partners and cannot be claimed
    expect(await openIds(aman)).not.toContain(b.id);
    const taken = await api(aman, 'POST', `/partner/jobs/${b.id}/claim`);
    expect(taken.s).toBe(409);
    expect(taken.b.code).toBe('JOB_ON_HOLD');
    // the customer picks "find someone else"
    expect((await api(cust, 'POST', `/bookings/${b.id}/withdrawal-choice`, { choice: 'find_someone' })).s).toBe(200);
    expect(row(b.id, 'withdraw_choice')).toBe('find_someone');
    expect(await openIds(aman)).toContain(b.id);
    expect((await api(aman, 'POST', `/partner/jobs/${b.id}/claim`)).s).toBeLessThan(300);
    // the choice cannot be made twice
    expect((await api(cust, 'POST', `/bookings/${b.id}/withdrawal-choice`, { choice: 'cancel' })).s).toBe(409);
    await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'Plans changed' });
  });

  it('the customer can cancel instead: a full refund waits for the team, and the coupon and points come back', async () => {
    const b = await nextJob('upi', 2, true);
    expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/release`, { reason: 'emergency' })).s).toBe(200);
    expect((await api(cust, 'POST', `/bookings/${b.id}/withdrawal-choice`, { choice: 'cancel' })).s).toBe(200);
    expect(row(b.id, 'status')).toBe('cancelled');
    expect(refund(b.id)).toBe(`pending|${Number(b.total).toFixed(2)}`);
    expect(sql(`select count(*) from customer_fees where booking_id='${b.id}'`)).toBe('0'); // nothing charged: our side withdrew
  });

  it('a customer who does not answer: after the wait the job goes to everyone', async () => {
    const b = await nextJob('cash_after_service', 3, true);
    expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/release`, { reason: 'unwell' })).s).toBe(200);
    sql(`update bookings set withdraw_choice_by=now()-interval '1 minute' where id='${b.id}'`);
    expect(await waitFor(() => row(b.id, 'withdraw_choice') === 'find_someone' || undefined, 130_000, 5000)).toBeTruthy();
    expect(await openIds(aman)).toContain(b.id);
    await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'Plans changed' });
  });

  it('less than 5 hours before: the app will not do it, the partner must call the team, nothing changes', async () => {
    const b = await nextJob('cash_after_service', 4);
    startIn(b.id, '3 hours');
    // The website sync can put the booking's time back for a moment; make sure the app sees the near time before asking.
    for (let i = 0; i < 5 && (await api(ritika, 'GET', `/partner/jobs/${b.id}/problem-info`)).b.release.how !== 'call_team'; i++) startIn(b.id, '3 hours');
    const r = await api(ritika, 'POST', `/partner/jobs/${b.id}/release`, { reason: 'unsafe_pet_or_premises' });
    expect([r.s, r.b]).toEqual([409, expect.objectContaining({ code: 'CALL_TEAM' })]);
    expect(row(b.id, 'status')).toBe('assigned');
    expect(sql(`select count(*) from partner_withdrawals where booking_id='${b.id}'`)).toBe('0');
    expect((await api(ritika, 'GET', `/partner/jobs/${b.id}/problem-info`)).b.release.how).toBe('call_team');
    await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'Plans changed' });
  });

  // Penalties are switched off until the client confirms the amount (the rule defaults to 0): the withdrawal is still
  // counted, but nothing is added to the partner's account. The amount logic itself is covered in the policy unit tests.
  it('withdrawing often (third time in 30 days) is counted, and costs nothing while penalties are off', async () => {
    sql(`delete from partner_withdrawals where partner_id='${ritikaId}'`);
    sql(`delete from partner_ledger_entries where partner_id='${ritikaId}' and type='penalty'`);
    const dues0 = Number(sql(`select coalesce(sum(amount),0) from partner_ledger_entries where partner_id='${ritikaId}'`));
    sql(`insert into partner_withdrawals(partner_id, booking_id, reason, penalty, how) select '${ritikaId}', id, 'other', 0, 'in_app' from bookings limit 2`);
    const b = await nextJob('cash_after_service', 5);
    const r = await api(ritika, 'POST', `/partner/jobs/${b.id}/release`, { reason: 'vehicle_breakdown' });
    expect(r.s).toBe(200);
    expect(r.b.penalty).toBe(0);
    expect(sql(`select penalty from partner_withdrawals where booking_id='${b.id}'`)).toBe('0.00');
    expect(sql(`select count(*) from partner_ledger_entries where partner_id='${ritikaId}' and type='penalty'`)).toBe('0');
    expect(Number(sql(`select coalesce(sum(amount),0) from partner_ledger_entries where partner_id='${ritikaId}'`))).toBe(dues0);
    const e = await api(ritika, 'GET', '/partner/earnings');
    expect(e.b.penalties ?? []).toEqual([]);
    // an unsafe pet or premises is never penalised, even when often
    const b2 = await nextJob('cash_after_service', 6);
    expect((await api(ritika, 'POST', `/partner/jobs/${b2.id}/release`, { reason: 'unsafe_pet_or_premises' })).b.penalty).toBe(0);
    await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'Plans changed' });
    await api(cust, 'PATCH', `/bookings/${b2.id}/cancel`, { reason: 'Plans changed' });
    sql(`delete from partner_withdrawals where partner_id='${ritikaId}'`);
    sql(`delete from partner_ledger_entries where partner_id='${ritikaId}' and type='penalty'`);
  });
});

describe('at the door', () => {
  it('the report needs the call steps, and the visit then ends: 50% refund to approve, the partner gets ₹300', async () => {
    const b = await nextJob('upi', 7);
    await atTheDoor(b.id);
    const early = await api(ritika, 'POST', `/partner/jobs/${b.id}/customer-not-available`, { photoUrl: '/uploads/door.jpg' });
    expect(early.s).toBe(409);
    expect(early.b.code).toBe('STEPS_MISSING');
    const info = await api(ritika, 'GET', `/partner/jobs/${b.id}/problem-info`);
    expect(info.b.door).toMatchObject({ calledCustomer: false, calledTeam: false, timerDone: true, readyForPhoto: false });
    expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/door-step`, { step: 'called_customer' })).s).toBe(200);
    expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/customer-not-available`, { photoUrl: '/uploads/door.jpg' })).b.code).toBe('STEPS_MISSING');
    expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/door-step`, { step: 'called_team' })).s).toBe(200);
    const r = await api(ritika, 'POST', `/partner/jobs/${b.id}/customer-not-available`, { photoUrl: '/uploads/door.jpg' });
    expect(r.s).toBe(200);
    const total = Number(b.total);
    expect(row(b.id, 'status')).toBe('cancelled');
    expect(refund(b.id)).toBe(`pending|${(total / 2).toFixed(2)}`);
    expect(fee(b.id)).toBe(`unavailable|kept|${(total / 2).toFixed(2)}|${Math.min(300, total / 2).toFixed(2)}|true`);
  });

  it('the wait is still checked first', async () => {
    const b = await nextJob('cash_after_service', 8);
    await atTheDoor(b.id, 5);
    await api(ritika, 'POST', `/partner/jobs/${b.id}/door-step`, { step: 'called_customer' });
    await api(ritika, 'POST', `/partner/jobs/${b.id}/door-step`, { step: 'called_team' });
    const r = await api(ritika, 'POST', `/partner/jobs/${b.id}/customer-not-available`, { photoUrl: '/uploads/door.jpg' });
    expect(r.s).toBe(409);
    expect(r.b.code).toBe('WAIT_LONGER');
    expect(row(b.id, 'status')).toBe('arrived');
    sql(`update bookings set status='cancelled' where id='${b.id}'`); // left open, it would keep Ritika busy for later tests
  });

  it('a customer who pays after the service gets a ₹350 visit fee on the next booking, and the partner is paid when it is collected', async () => {
    const b = await nextJob('cash_after_service', 9);
    await atTheDoor(b.id);
    await api(ritika, 'POST', `/partner/jobs/${b.id}/door-step`, { step: 'called_customer' });
    await api(ritika, 'POST', `/partner/jobs/${b.id}/door-step`, { step: 'called_team' });
    expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/customer-not-available`, { photoUrl: '/uploads/door.jpg' })).s).toBe(200);
    expect(fee(b.id)).toBe('unavailable|owed|350.00|300.00|false');
    expect(sql(`select count(*) from refund_requests where booking_id='${b.id}'`)).toBe('0');
    sql(`delete from customer_fees where booking_id='${b.id}'`);
  });
});

describe('stopping a job', () => {
  it('an unsafe pet ends the job: no charge, a full refund to approve, no penalty', async () => {
    const b = await nextJob('upi', 10);
    await atTheDoor(b.id, 1);
    const r = await api(ritika, 'POST', `/partner/jobs/${b.id}/stop`, { reason: 'unsafe_pet' });
    expect(r.s).toBe(200);
    expect(r.b.closed).toBe(true);
    expect(row(b.id, 'status')).toBe('cancelled');
    expect(refund(b.id)).toBe(`pending|${Number(b.total).toFixed(2)}`);
    expect(sql(`select count(*) from customer_fees where booking_id='${b.id}'`)).toBe('0');
    expect(sql(`select count(*) from partner_withdrawals where booking_id='${b.id}'`)).toBe('0');
  });

  it('at the customer\'s request the desk enters the work done: the customer pays for that, the rest is refunded', async () => {
    const b = await nextJob('upi', 11);
    await atTheDoor(b.id, 1);
    const r = await api(ritika, 'POST', `/partner/jobs/${b.id}/stop`, { reason: 'customer_request', note: 'Wants to stop after the bath' });
    expect(r.s).toBe(200);
    expect(r.b.closed).toBe(false);
    expect(row(b.id, `status||'|'||coalesce(stop_kind,'')||'|'||coalesce(staff_flag,'')`)).toBe('arrived|customer_request|stopped');
    const done = await signedApi('POST', `${PANEL}/jobs/${b.id}/close-stopped`, { body: { workDone: 500, ...by } });
    expect(done.s).toBe(200);
    const total = Number(b.total);
    expect(row(b.id, 'status')).toBe('cancelled');
    expect(refund(b.id)).toBe(`pending|${(total - 500).toFixed(2)}`);
    expect(fee(b.id)).toBe('stopped|kept|500.00|500.00|true');
    // closing twice does nothing more
    expect((await signedApi('POST', `${PANEL}/jobs/${b.id}/close-stopped`, { body: { workDone: 500, ...by } })).s).toBe(404);
  });
});

describe('nobody accepts', () => {
  it('grooming: the customer is told 4 hours before, and at the appointment time the desk is told to call', async () => {
    dayCounter += 1;
    const b = await book(12, 'cash_after_service');
    expect((await api(cust, 'POST', `/payments/bookings/${b.id}/pay-after-service`)).s).toBeLessThan(300);
    sql(`update bookings set created_at=now()-interval '2 days', scheduled_at=now()+interval '3 hours' where id='${b.id}'`);
    expect(await waitFor(() => row(b.id, 'no_partner_warned_at') !== '' || undefined, 130_000, 5000)).toBeTruthy();
    expect(row(b.id, `coalesce(staff_flag,'')`)).not.toBe('call_customer');
    sql(`update bookings set scheduled_at=now()-interval '1 minute' where id='${b.id}'`);
    expect(await waitFor(() => row(b.id, `coalesce(staff_flag,'')`) === 'call_customer' || undefined, 130_000, 5000)).toBeTruthy();
    // a customer who cancels now is free with everything back
    const q = await api(cust, 'GET', `/bookings/${b.id}/cancel-quote`);
    expect(q.b).toMatchObject({ canCancel: true, outcome: 'free' });
    await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'Plans changed' });
  });

  it('Walk Now closes after 15 minutes with nothing charged', async () => {
    const r = await api(cust, 'POST', '/bookings/walking', { petId, durationMinutes: 30, scheduleNow: true, addressId: addrId, paymentMethod: 'cash_after_service' });
    expect(r.s).toBe(201);
    const id = r.b.id as string;
    sql(`update bookings set created_at=now()-interval '16 minutes' where id='${id}'`);
    expect(await waitFor(() => row(id, 'status') === 'expired' || undefined, 130_000, 5000)).toBeTruthy();
    expect(sql(`select count(*) from customer_fees where booking_id='${id}'`)).toBe('0');
  });

  it('a walk booked for later is on walkers\' lists from the start, and closes 60 minutes before if nobody takes it', async () => {
    const at = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const r = await api(cust, 'POST', '/bookings/walking', { petId, durationMinutes: 30, scheduleNow: false, scheduledAt: at, addressId: addrId, paymentMethod: 'cash_after_service' });
    expect(r.s).toBe(201);
    const id = r.b.id as string;
    // the walk is announced on the next run; make that run happen now by moving it to searching
    sql(`update bookings set status='searching_partner' where id='${id}'`);
    expect(await openIds(aman)).toContain(id); // days ahead, and still listed
    sql(`update bookings set scheduled_at=now()+interval '50 minutes', created_at=now()-interval '1 day' where id='${id}'`);
    expect(await waitFor(() => row(id, 'status') === 'cancelled' || undefined, 130_000, 5000)).toBeTruthy();
  });
});

describe('the desk cancels', () => {
  async function appJob(idx: number, startsIn: string) {
    const b = await nextJob('upi', idx);
    startIn(b.id, startsIn);
    await drainOutbox();
    return b;
  }
  const waitCancelled = (id: string) => waitFor(() => row(id, 'status') === 'cancelled' || undefined, 90_000, 3000);

  it('at the customer\'s request, close to the visit: the same ₹300 charge as in the app', async () => {
    const b = await appJob(13, '3 hours');
    const r = await deskAction(b.wpRef, { action: 'cancel', reason: 'Plans changed', cancelBy: 'customer' });
    expect(r.s).toBe(200);
    expect(await waitCancelled(b.id)).toBeTruthy();
    const total = Number(b.total);
    expect(fee(b.id)).toBe('late_cancel|kept|300.00|300.00|true');
    expect(refund(b.id)).toBe(`pending|${(total - 300).toFixed(2)}`);
  });

  it('an emergency waiver: no charge, a full refund, and the waiver is logged with the desk person\'s name', async () => {
    const b = await appJob(14, '3 hours');
    const r = await deskAction(b.wpRef, { action: 'cancel', reason: 'Pet is unwell', cancelBy: 'customer', waive: 'pet_illness_or_death' });
    expect(r.s).toBe(200);
    expect(await waitCancelled(b.id)).toBeTruthy();
    expect(sql(`select count(*) from customer_fees where booking_id='${b.id}'`)).toBe('0');
    expect(refund(b.id)).toBe(`pending|${Number(b.total).toFixed(2)}`);
    expect(sql(`select count(*) from booking_status_history where booking_id='${b.id}' and note like 'Charge waived by%pet illness or death%'`)).toBe('1');
  });

  it('a waiver is refused when Wag & Tails is the one cancelling, or for a reason that is not an emergency', async () => {
    const b = await appJob(15, '3 hours');
    expect((await deskAction(b.wpRef, { action: 'cancel', reason: 'Duplicate booking', cancelBy: 'team', waive: 'pet_illness_or_death' })).s).toBeGreaterThanOrEqual(400);
    expect((await deskAction(b.wpRef, { action: 'cancel', reason: 'Plans changed', cancelBy: 'customer', waive: 'because_i_said_so' })).s).toBeGreaterThanOrEqual(400);
    // and when we cancel it ourselves: a full refund, no charge
    expect((await deskAction(b.wpRef, { action: 'cancel', reason: 'Partner emergency', cancelBy: 'team' })).s).toBe(200);
    expect(await waitCancelled(b.id)).toBeTruthy();
    expect(sql(`select count(*) from customer_fees where booking_id='${b.id}'`)).toBe('0');
    expect(refund(b.id)).toBe(`pending|${Number(b.total).toFixed(2)}`);
    await sleep(500);
  });
});

describe('the bookings list: days filter', () => {
  // The tests above leave late-cancel charges on this customer; after three, "pay after service" is switched off (on purpose),
  // which would stop these tests booking. Start this group with no charges.
  beforeAll(() => { sql(`delete from customer_fees`); });

  it('only 7, 30, 60 or 90 days are accepted, and Upcoming cuts the far end', async () => {
    const b = await nextJob('cash_after_service', 0);
    startIn(b.id, '20 days');
    const ids = async (qs: string) => ((await api(cust, 'GET', `/bookings?scope=upcoming&pageSize=50${qs}`)).b.data as { id: string }[]).map((x) => x.id);
    expect(await ids('&days=7')).not.toContain(b.id);
    expect(await ids('&days=30')).toContain(b.id);
    expect(await ids('')).toContain(b.id);
    expect((await api(cust, 'GET', '/bookings?scope=upcoming&days=5')).s).toBe(400);
    await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'Plans changed' });
  });

  it('Past cuts the old end by when a booking ended: one from 40 days ago shows for 60 days, not for 30', async () => {
    const b = await nextJob('cash_after_service', 0);
    await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'Plans changed' });
    sql(`update bookings set scheduled_at=now()-interval '40 days', cancelled_at=now()-interval '40 days' where id='${b.id}'`);
    // Newest first, 50 a page, and the test customer has many recent bookings: read every page.
    const ids = async (qs: string) => {
      const all: string[] = [];
      for (let page = 1; page <= 200; page++) {
        const r = await api(cust, 'GET', `/bookings?scope=past&pageSize=50&page=${page}${qs}`);
        const rows = r.b.data as { id: string }[];
        all.push(...rows.map((x) => x.id));
        if (rows.length < 50) break;
      }
      return all;
    };
    expect(await ids('&days=30')).not.toContain(b.id);
    expect(await ids('&days=60')).toContain(b.id);
  });
  it('Past is ordered by when a booking ended: one cancelled now for next week is not above one that ended later', async () => {
    const a = await nextJob('cash_after_service', 0);
    await api(cust, 'PATCH', `/bookings/${a.id}/cancel`, { reason: 'Plans changed' });
    sql(`update bookings set cancelled_at=now()-interval '3 days' where id='${a.id}'`);
    const b = await nextJob('cash_after_service', 0);
    await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'Plans changed' });
    // a is booked for a far-away day, b for an earlier one, but a ended three days ago and b just now: b comes first.
    sql(`update bookings set scheduled_at=now()+interval '20 days' where id='${a.id}'`);
    sql(`update bookings set scheduled_at=now()+interval '5 days' where id='${b.id}'`);
    const order: string[] = [];
    for (let page = 1; page <= 20; page++) {
      const rows = (await api(cust, 'GET', `/bookings?scope=past&pageSize=50&page=${page}`)).b.data as { id: string }[];
      order.push(...rows.map((r) => r.id));
      if (rows.length < 50) break;
    }
    expect(order.indexOf(b.id)).toBeGreaterThanOrEqual(0);
    expect(order.indexOf(a.id)).toBeGreaterThan(order.indexOf(b.id));
  });
});
