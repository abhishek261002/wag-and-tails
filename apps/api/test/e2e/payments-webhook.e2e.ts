// The Razorpay webhook: payment marked paid even when the app never calls confirm; replays and wrong signatures do nothing.
// Needs the API started with RAZORPAY_WEBHOOK_SECRET=local-webhook-secret (the mock payment provider is fine).
import { createHmac } from 'crypto';
import { APP_CUSTOMER, PARTNERS, api, cleanupAuditBookings, http, istDate, login, otpLogin, preflight, resetWorld, sql, userId, API } from './helpers';

const SECRET = process.env.E2E_WEBHOOK_SECRET ?? 'local-webhook-secret';
const PAYID = `pay_hook_${Date.now()}`;
let cust = '', ritika = '', custId = '', petId = '', addrId = '', pkgId = '';

async function webhook(event: unknown, secret = SECRET, tamper = false) {
  const raw = JSON.stringify(event);
  const sig = createHmac('sha256', secret).update(raw).digest('hex');
  return http('POST', API + '/webhooks/razorpay', { raw: tamper ? raw + ' ' : raw, headers: { 'x-razorpay-signature': sig } });
}
const captured = (orderId: string, payId: string) => ({ event: 'payment.captured', payload: { payment: { entity: { id: payId, order_id: orderId, method: 'upi', status: 'captured' } } } });

beforeAll(async () => {
  await preflight();
  resetWorld();
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  cust = await otpLogin(APP_CUSTOMER);
  custId = userId(APP_CUSTOMER);
  petId = sql(`select id from pets where customer_id='${custId}' and species='dog' and is_active limit 1`);
  addrId = sql(`select id from addresses where user_id='${custId}' and city='Lucknow' and pincode ~ '^[0-9]{6}$' limit 1`);
  pkgId = sql(`select id from grooming_packages where wp_id='pkfull'`);
});
afterAll(() => { try { cleanupAuditBookings(); sql(`delete from customer_fees`); sql(`delete from refund_requests`); } catch { /* best effort */ } });

describe('Razorpay webhook', () => {
  it('pays a booking by itself when the customer closed the app, once, and a replay changes nothing', async () => {
    const slots = await api(cust, 'GET', `/grooming/slots?packageId=${pkgId}&date=${istDate(3)}&addressId=${addrId}`);
    const b = await api(cust, 'POST', '/bookings/grooming', { petId, packageId: pkgId, scheduledAt: slots.b[2], addressId: addrId, paymentMethod: 'upi' });
    expect(b.s).toBe(201);
    const order = await api(cust, 'POST', '/payments/orders', { bookingId: b.b.id });
    const orderId: string = order.b.providerOrderId;
    expect(sql(`select status from bookings where id='${b.b.id}'`)).toBe('pending_payment');
    // the customer never comes back to the app: Razorpay tells us
    const r1 = await webhook(captured(orderId, PAYID));
    expect(r1.s).toBe(200);
    expect(r1.b.handled).toBe('payment_paid');
    expect(sql(`select payment_status||'|'||status from bookings where id='${b.b.id}'`)).toMatch(/^paid\|(confirmed|needs_partner)$/);
    expect(sql(`select status||'|'||provider_payment_id from payments where booking_id='${b.b.id}'`)).toBe('paid|' + PAYID);
    // Razorpay sends it again, and the app also confirms late: nothing happens twice
    expect((await webhook(captured(orderId, PAYID))).b.handled).toBe('already_paid');
    const late = await api(cust, 'PATCH', `/payments/${order.b.payment.id}/confirm`, { method: 'upi', providerPaymentId: PAYID, signature: 'mock' });
    expect(late.s).toBeLessThan(300);
    expect(Number(sql(`select count(*) from payments where booking_id='${b.b.id}'`))).toBe(1);
    // the job is offered to partners as normal
    expect((await api(ritika, 'POST', `/partner/jobs/${b.b.id}/claim`, {})).s).toBeLessThan(300);
    await api(cust, 'PATCH', `/bookings/${b.b.id}/cancel`, { reason: 'audit cleanup' });
  });

  it('refuses a wrong secret, a tampered body and an unknown order does nothing', async () => {
    expect((await webhook(captured('order_x', 'pay_x'), 'not-the-secret')).s).toBe(400);
    expect((await webhook(captured('order_x', 'pay_x'), SECRET, true)).s).toBe(400);
    const none = await http('POST', API + '/webhooks/razorpay', { raw: JSON.stringify(captured('order_x', 'pay_x')) });
    expect(none.s).toBe(400);
    const unknown = await webhook(captured('order_never_seen', 'pay_never'));
    expect(unknown.s).toBe(200);
    expect(unknown.b.handled).toBe('unknown_order');
  });

  it('a failed refund puts the request back on the team\'s list', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    sql(`delete from refund_requests where booking_id='${id}'`);
    sql(`delete from refunds where provider_refund_id='rfnd_audit_1'`);
    const pay = sql(`select id from payments limit 1`);
    sql(`insert into refunds (payment_id, amount, reason, status, provider_refund_id) values ('${pay}', 100, 'audit', 'processing', 'rfnd_audit_1')`);
    sql(`insert into refund_requests (booking_id, customer_id, payment_id, amount, amount_asked, status, reason, provider_refund_id, updated_at) values ('${id}', '${custId}', '${pay}', 100, 100, 'paid', 'audit', 'rfnd_audit_1', now())`);
    const r = await webhook({ event: 'refund.failed', payload: { refund: { entity: { id: 'rfnd_audit_1' } } } });
    expect(r.b.handled).toBe('refund_failed');
    expect(sql(`select status from refund_requests where booking_id='${id}'`)).toBe('failed');
    expect(sql(`select status from refunds where provider_refund_id='rfnd_audit_1'`)).toBe('failed');
    sql(`delete from refund_requests where booking_id='${id}'`);
    sql(`delete from refunds where provider_refund_id='rfnd_audit_1'`);
  });
});
