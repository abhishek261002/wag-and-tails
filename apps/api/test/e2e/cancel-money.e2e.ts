// Cancellation money, end to end with the mock payment provider: a refund waits for the team, a late charge is kept or
// added to the next booking, the partner is credited once it is collected, and repeated late cancels switch pay-after off.
import {
  ADMIN, APP_CUSTOMER, PARTNERS, api, cleanupAuditBookings, drainOutbox, istDate, login, otpLogin, pluginBooking, preflight, resetWorld, signedApi, sql, userId, wp,
} from './helpers';

let admin = '', ritika = '', cust = '';
let custId = '', petId = '', addrId = '', pkgId = '';

const PANEL = 'connector/panel';
const by = { by: 'Test Desk', role: 'staff' };

async function slot(day: string, idx = 0) {
  const r = await api(cust, 'GET', `/grooming/slots?packageId=${pkgId}&date=${day}&addressId=${addrId}`);
  return (r.b as string[])[idx]!;
}
async function book(day: string, idx: number, method: 'upi' | 'cash_after_service') {
  const r = await api(cust, 'POST', '/bookings/grooming', { petId, packageId: pkgId, scheduledAt: await slot(day, idx), addressId: addrId, paymentMethod: method });
  if (r.s !== 201) throw new Error(`booking refused: ${r.s} ${JSON.stringify(r.b)}`);
  return r.b as { id: string; total: number | string };
}
/** An online booking that is paid (mock provider) and accepted by Ritika. */
async function paidJob(day: string, idx: number) {
  const b = await book(day, idx, 'upi');
  const order = await api(cust, 'POST', '/payments/orders', { bookingId: b.id });
  expect(order.s).toBe(201);
  const pay = await api(cust, 'PATCH', `/payments/${order.b.payment.id}/confirm`, { method: 'upi', providerPaymentId: `pay_${Date.now()}`, signature: 'mock' });
  expect(pay.s).toBeLessThan(300);
  expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/claim`)).s).toBeLessThan(300);
  return b;
}
async function payAfterJob(day: string, idx: number) {
  const b = await book(day, idx, 'cash_after_service');
  expect((await api(cust, 'POST', `/payments/bookings/${b.id}/pay-after-service`)).s).toBeLessThan(300);
  expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/claim`)).s).toBeLessThan(300);
  return b;
}
const startIn = (id: string, interval: string) => sql(`update bookings set scheduled_at=now()+interval '${interval}' where id='${id}'`);
const cancel = (id: string, reason = 'Plans changed') => api(cust, 'PATCH', `/bookings/${id}/cancel`, { reason });
const fee = (id: string) => sql(`select status||'|'||amount||'|'||partner_pay||'|'||coalesce(partner_paid_at::text,'') from customer_fees where booking_id='${id}'`);

beforeAll(async () => {
  await preflight();
  resetWorld();
  admin = await login(ADMIN.email, ADMIN.password);
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  cust = await otpLogin(APP_CUSTOMER);
  custId = userId(APP_CUSTOMER);
  petId = sql(`select id from pets where customer_id='${custId}' and species='dog' and is_active limit 1`);
  addrId = sql(`select id from addresses where user_id='${custId}' and city='Lucknow' and pincode ~ '^[0-9]{6}$' limit 1`);
  pkgId = sql(`select id from grooming_packages where wp_id='pkfull'`);
  await api(admin, 'POST', '/admin/wp/sync');
});
afterAll(() => { try { cleanupAuditBookings(); sql(`delete from customer_fees`); sql(`delete from refund_requests`); } catch { /* best effort */ } });

describe('refunds wait for the team', () => {
  it('a free cancel of a paid booking asks for a full refund; nothing moves until it is approved', async () => {
    const b = await paidJob(istDate(6), 0);
    startIn(b.id, '3 days');
    expect((await cancel(b.id)).s).toBeLessThan(300);
    const total = Number(b.total);
    expect(sql(`select status||'|'||amount from refund_requests where booking_id='${b.id}'`)).toBe(`pending|${total.toFixed(2)}`);
    expect(Number(sql(`select count(*) from refunds r join payments p on p.id=r.payment_id where p.booking_id='${b.id}'`))).toBe(0);
    const m = await api(cust, 'GET', `/bookings/${b.id}/money`);
    expect(m.b.refund).toMatchObject({ status: 'pending', amount: total });
    expect(m.b.fee).toBeNull();

    const ov = await signedApi('GET', `${PANEL}/overview`);
    expect(ov.b.refunds.count).toBeGreaterThanOrEqual(1);
    expect(ov.b.refunds.amount).toBeGreaterThanOrEqual(total);
    const list = await signedApi('GET', `${PANEL}/refunds`, { query: { status: 'pending' } });
    expect(list.s).toBe(200);
    expect(list.b.items.some((x: any) => x.booking?.id === b.id)).toBe(true);

    const ok = await signedApi('POST', `${PANEL}/refunds/${sql(`select id from refund_requests where booking_id='${b.id}'`)}/approve`, { body: by });
    expect(ok.s).toBe(200);
    expect(sql(`select status from refund_requests where booking_id='${b.id}'`)).toBe('paid');
    expect(Number(sql(`select count(*) from refunds r join payments p on p.id=r.payment_id where p.booking_id='${b.id}'`))).toBe(1);
    expect(sql(`select payment_status from bookings where id='${b.id}'`)).toBe('refunded');
    // a second approval cannot send the money twice
    const again = await signedApi('POST', `${PANEL}/refunds/${sql(`select id from refund_requests where booking_id='${b.id}'`)}/approve`, { body: by });
    expect(again.s).toBe(409);
  });

  it('a late cancel of a paid booking keeps ₹300 and asks for the rest; the team can change the amount or reject', async () => {
    const b = await paidJob(istDate(6), 1);
    startIn(b.id, '5 hours');
    expect((await cancel(b.id)).s).toBeLessThan(300);
    const total = Number(b.total);
    expect(sql(`select amount from refund_requests where booking_id='${b.id}'`)).toBe((total - 300).toFixed(2));
    // kept from the payment, so the partner is credited now
    expect(fee(b.id)).toMatch(/^kept\|300\.00\|300\.00\|.+/);
    const id = sql(`select id from refund_requests where booking_id='${b.id}'`);
    const noWhy = await signedApi('POST', `${PANEL}/refunds/${id}/reject`, { body: by });
    expect(noWhy.s).toBe(400);
    const nope = await signedApi('POST', `${PANEL}/refunds/${id}/reject`, { body: { ...by, note: 'Customer already got it' } });
    expect(nope.s).toBe(200);
    expect(sql(`select status from refund_requests where booking_id='${b.id}'`)).toBe('rejected');
    const earn = await api(ritika, 'GET', '/partner/earnings');
    expect(earn.b.cancellationPay.some((c: any) => c.bookingId === b.id && c.amount === 300)).toBe(true);
  });

  it('the team can change the amount before approving', async () => {
    const b = await paidJob(istDate(6), 2);
    startIn(b.id, '4 days');
    await cancel(b.id);
    const id = sql(`select id from refund_requests where booking_id='${b.id}'`);
    const r = await signedApi('POST', `${PANEL}/refunds/${id}/approve`, { body: { ...by, amount: 100 } });
    expect(r.s).toBe(200);
    expect(sql(`select amount||'|'||amount_asked from refund_requests where id='${id}'`)).toBe(`100.00|${Number(b.total).toFixed(2)}`);
    expect(sql(`select status from payments where booking_id='${b.id}'`)).toBe('paid'); // only partly refunded
  });
});

describe('a late cancel when paying after the service', () => {
  let lateId = '';
  it('no refund; ₹300 is owed and shown on the customer\'s next bill', async () => {
    const b = await payAfterJob(istDate(7), 0);
    lateId = b.id;
    startIn(b.id, '6 hours');
    expect((await cancel(b.id)).s).toBeLessThan(300);
    expect(Number(sql(`select count(*) from refund_requests where booking_id='${b.id}'`))).toBe(0);
    expect(fee(b.id)).toMatch(/^owed\|300\.00\|300\.00\|$/);
    const f = await api(cust, 'GET', '/me/fees');
    expect(f.b.total).toBe(300);
    expect(f.b.lines[0].label).toMatch(/^Late cancellation fee \(/);
    const m = await api(cust, 'GET', `/bookings/${b.id}/money`);
    expect(m.b.fee).toMatchObject({ status: 'owed', amount: 300 });
  });

  it('the next booking carries it: the total is higher, and cancelling that booking frees the charge again', async () => {
    const next = await book(istDate(8), 0, 'cash_after_service');
    const base = Number(sql(`select subtotal-discount from bookings where id='${next.id}'`));
    expect(Number(next.total)).toBe(base + 300);
    expect(sql(`select fees_amount from bookings where id='${next.id}'`)).toBe('300.00');
    expect(sql(`select status from customer_fees where booking_id='${lateId}'`)).toBe('applied');
    expect((await api(cust, 'GET', '/me/fees')).b.total).toBe(0);
    expect((await api(cust, 'POST', `/payments/bookings/${next.id}/pay-after-service`)).s).toBeLessThan(300);
    expect((await cancel(next.id)).s).toBeLessThan(300);
    expect(sql(`select status from customer_fees where booking_id='${lateId}'`)).toBe('owed');
  });

  it('when the team waives it, it is gone and the partner is not paid for it', async () => {
    const id = sql(`select id from customer_fees where booking_id='${lateId}'`);
    expect((await signedApi('POST', `${PANEL}/fees/${id}/waive`, { body: by })).s).toBe(400); // a reason is needed
    expect((await signedApi('POST', `${PANEL}/fees/${id}/waive`, { body: { ...by, note: 'Pet was unwell' } })).s).toBe(200);
    expect(fee(lateId)).toMatch(/^waived\|300\.00\|300\.00\|$/);
    expect((await api(cust, 'GET', '/me/fees')).b.total).toBe(0);
  });
});

describe('reward points', () => {
  const bal = () => Number(wp(`echo wt_points_balance('9876543210');`));
  async function withPoints(day: string, idx: number) {
    const q = await api(cust, 'POST', '/grooming/quote', { packageId: pkgId, addressId: addrId, petId, usePoints: true });
    expect(q.s).toBe(201);
    expect(q.b.pointsUsed).toBeGreaterThan(0);
    const r = await api(cust, 'POST', '/bookings/grooming', { petId, packageId: pkgId, scheduledAt: await slot(day, idx), addressId: addrId, paymentMethod: 'cash_after_service', usePoints: true, expectTotal: q.b.total });
    expect(r.s).toBe(201);
    expect((await api(cust, 'POST', `/payments/bookings/${r.b.id}/pay-after-service`)).s).toBeLessThan(300);
    await api(ritika, 'POST', `/partner/jobs/${r.b.id}/claim`);
    return { id: r.b.id as string, used: q.b.pointsUsed as number };
  }
  it('used points are not returned on a late cancel, but come back on a free one', async () => {
    sql(`delete from customer_fees`);
    wp(`wt_points_add( '9876543210', 2000, 'Test top-up' );`); // the late cancel keeps its points used, so there must be enough for a second booking
    const before = bal();
    const late = await withPoints(istDate(10), 0);
    expect(bal()).toBe(before - late.used);
    startIn(late.id, '6 hours');
    expect((await cancel(late.id)).s).toBeLessThan(300);
    await drainOutbox();
    expect(bal()).toBe(before - late.used); // a late cancellation: the points stay used
    sql(`delete from customer_fees`);
    const mid = bal();
    const free = await withPoints(istDate(10), 1);
    startIn(free.id, '4 days');
    expect((await cancel(free.id)).s).toBeLessThan(300);
    await drainOutbox();
    expect(bal()).toBe(mid); // free cancel: back to where it was before this booking
    sql(`delete from customer_fees`);
  }, 120000);
});

describe('repeated late cancels', () => {
  it('after three, pay after service is switched off', async () => {
    sql(`delete from customer_fees`);
    for (let i = 0; i < 3; i++) {
      const b = await payAfterJob(istDate(2 + i), 0);
      startIn(b.id, '6 hours');
      expect((await cancel(b.id)).s).toBeLessThan(300);
      // keep the owed charges from piling onto later bookings in this test
    }
    expect((await api(cust, 'GET', '/me/fees')).b.mustPayOnline).toBe(true);
    const r = await api(cust, 'POST', '/bookings/grooming', { petId, packageId: pkgId, scheduledAt: await slot(istDate(5), 1), addressId: addrId, paymentMethod: 'cash_after_service' });
    expect(r.s).toBe(409);
    expect(r.b.code).toBe('PAY_ONLINE_REQUIRED');
    // paying online still works
    const online = await api(cust, 'POST', '/bookings/grooming', { petId, packageId: pkgId, scheduledAt: await slot(istDate(5), 1), addressId: addrId, paymentMethod: 'upi' });
    expect(online.s).toBe(201);
    await api(cust, 'PATCH', `/bookings/${online.b.id}/cancel`, { reason: 'audit cleanup' });
    sql(`delete from customer_fees`);
  });
});

describe('cancelled by the desk', () => {
  it('a booking the desk cancels gets a full refund request', async () => {
    const b = await paidJob(istDate(4), 1);
    const ref = sql(`select wp_ref from bookings where id='${b.id}'`);
    await drainOutbox();
    expect((await pluginBooking(ref)).status).toBeTruthy();
    // the desk cancels on the website; the change comes back to the apps
    const { deskAction, waitFor } = await import('./helpers');
    expect((await deskAction(ref, { action: 'cancel', reason: 'Other', details: 'Duplicate booking' })).s).toBe(200);
    const row = await waitFor(() => sql(`select amount from refund_requests where booking_id='${b.id}'`) || undefined, 60000, 2000);
    expect(Number(row)).toBe(Number(b.total));
    expect(sql(`select count(*) from customer_fees where booking_id='${b.id}'`)).toBe('0');
  }, 180000);
});
