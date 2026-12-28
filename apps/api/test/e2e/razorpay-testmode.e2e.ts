// The real Razorpay, with TEST keys: the real payment window in a browser, the test bank, real signatures, real test
// refunds. No money moves. Walks are always paid afterwards, so they are not here. Skipped unless RZP_TEST_KEY_ID and RZP_TEST_KEY_SECRET are set and the API runs with
// PAYMENT_PROVIDER=razorpay and the same two keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET). Never run it with live keys.
import { createHmac } from 'crypto';
import { API, APP_CUSTOMER, PARTNERS, api, cleanupAuditBookings, http, istDate, login, otpLogin, preflight, resetWorld, signedApi, sql, userId } from './helpers';

const KEY = process.env.RZP_TEST_KEY_ID ?? '', SEC = process.env.RZP_TEST_KEY_SECRET ?? '';
const on = KEY.startsWith('rzp_test_') && !!SEC;
jest.setTimeout(150_000);
// Razorpay refuses an obviously made-up number (9876543210, our test customer) and asks for another one.
const REAL_LOOKING = '+919123400001';
let browser: any, cust = '', ritika = '', petId = '', addrId = '', pkgId = '', n = 0;

const rzp = async (path: string) => (await fetch('https://api.razorpay.com/v1' + path, { headers: { Authorization: 'Basic ' + Buffer.from(`${KEY}:${SEC}`).toString('base64') } })).json() as Promise<any>;
type Order = { providerOrderId: string; keyId: string; payer: { contact: string; email: string; name: string }; amount: number };
type Paid = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };

/** Opens the payment window with exactly what the app gives it, and answers on the test bank's page. */
async function checkout(o: Order, outcome: 'Success' | 'Failure' | 'close'): Promise<{ res: any; fails: string[]; text: string }> {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  try {
    const p = await ctx.newPage();
    await p.route('https://pay.local.test/', (r: any) => r.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' }));
    await p.goto('https://pay.local.test/');
    await p.addScriptTag({ url: 'https://checkout.razorpay.com/v1/checkout.js' });
    await p.evaluate((x: any) => {
      const w = globalThis as any; w.res = null; w.fails = [];
      const r = new w.Razorpay({ ...x, handler: (y: any) => { w.res = y; }, modal: { ondismiss: () => { w.res = { dismissed: true }; } } });
      r.on('payment.failed', (e: any) => w.fails.push(String(e.error?.description))); r.open();
    }, { key: o.keyId, amount: Math.round(o.amount * 100), currency: 'INR', order_id: o.providerOrderId, name: 'Wag & Tails', prefill: { ...o.payer, contact: o.payer.contact.replace(APP_CUSTOMER, REAL_LOOKING) }, readonly: { contact: true }, remember_customer: false });
    const f = p.frameLocator('iframe.razorpay-checkout-frame');
    await f.getByText('Netbanking', { exact: true }).first().waitFor({ timeout: 40_000 });
    const text = String(await f.locator('body').innerText()).replace(/\s+/g, '');
    if (outcome === 'close') return { res: null, fails: [], text };
    await f.getByText('Netbanking', { exact: true }).first().click();
    const pop = ctx.waitForEvent('page', { timeout: 40_000 }); pop.catch(() => {});
    await f.getByText('Canara Bank', { exact: true }).first().click();
    // the bank opens by itself, or after the fee breakup is accepted
    const go = f.getByRole('button', { name: /continue|pay/i }).last();
    await Promise.race([pop, go.waitFor({ timeout: 15_000 }).then(() => go.click({ timeout: 5_000 })).catch(() => {})]);
    const bank = await pop;
    await bank.getByRole('button', { name: new RegExp(outcome, 'i') }).click({ timeout: 40_000 });
    await p.waitForFunction(() => (globalThis as any).res || (globalThis as any).fails.length, null, { timeout: 40_000 });
    return { ...(await p.evaluate(() => ({ res: (globalThis as any).res, fails: (globalThis as any).fails }))), text };
  } finally { await ctx.close(); }
}
const orderFor = async (token: string, body: object) => {
  const r = await api(token, 'POST', '/payments/orders', body);
  if (r.s !== 201) throw new Error(`payment order refused ${r.s} ${JSON.stringify(r.b)}`);
  return { ...r.b, amount: Number(r.b.payment.amount) } as Order & { payment: { id: string } };
};
const confirm = (token: string, id: string, p: Paid) => api(token, 'PATCH', `/payments/${id}/confirm`, { method: 'upi', providerPaymentId: p.razorpay_payment_id, signature: p.razorpay_signature });
const book = async () => {
  const day = istDate(3 + Math.floor(n / 3)), idx = (n++ % 3) * 4;
  const slots = await api<string[]>(cust, 'GET', `/grooming/slots?packageId=${pkgId}&date=${day}&addressId=${addrId}`);
  const b = await api(cust, 'POST', '/bookings/grooming', { petId, packageId: pkgId, scheduledAt: slots.b[idx], addressId: addrId, paymentMethod: 'upi' });
  if (b.s !== 201) throw new Error(`booking refused ${b.s} ${JSON.stringify(b.b)}`);
  return b.b as { id: string; total: number };
};
const approve = async (where: string) => {
  const id = sql(`select id from refund_requests where ${where}`);
  expect((await signedApi('POST', `connector/panel/refunds/${id}/approve`, { body: { by: 'Test Desk', role: 'staff' } })).s).toBe(200);
  expect(sql(`select status from refund_requests where id='${id}'`)).toBe('paid');
};
const hook = (event: unknown) => {
  const raw = JSON.stringify(event);
  return http('POST', API + '/webhooks/razorpay', { raw, headers: { 'x-razorpay-signature': createHmac('sha256', process.env.E2E_WEBHOOK_SECRET ?? 'local-webhook-secret').update(raw).digest('hex') } });
};

(on ? describe : describe.skip)('Razorpay test mode', () => {
  beforeAll(async () => {
    await preflight(); resetWorld();
    browser = await require('playwright').chromium.launch();
    [cust, ritika] = [await otpLogin(APP_CUSTOMER), await login(PARTNERS.ritika.email, PARTNERS.ritika.password)];
    const id = userId(APP_CUSTOMER);
    petId = sql(`select id from pets where customer_id='${id}' and species='dog' and is_active limit 1`);
    addrId = sql(`select id from addresses where user_id='${id}' and city='Lucknow' and pincode ~ '^[0-9]{6}$' limit 1`);
    pkgId = sql(`select id from grooming_packages where wp_id='pkfull'`);
  }, 150_000);
  afterAll(async () => {
    await browser?.close();
    try { cleanupAuditBookings(); sql(`delete from customer_fees`); sql(`delete from refund_requests`); } catch { /* best effort */ }
  });

  it('grooming: closed, then declined, then paid; a forged signature is refused; a free cancel sends it all back', async () => {
    const b = await book();
    const o = await orderFor(cust, { bookingId: b.id });
    expect(o.keyId).toBe(KEY);
    expect(o.payer.contact).toBe(APP_CUSTOMER);
    expect((await checkout(o, 'close')).text).toContain(REAL_LOOKING.slice(-5));
    expect((await checkout(o, 'Failure')).fails.length).toBeGreaterThan(0);
    expect(sql(`select status||'|'||payment_status from bookings where id='${b.id}'`)).toBe('pending_payment|pending');
    const { res } = await checkout(o, 'Success');
    expect((await confirm(cust, o.payment.id, { ...res, razorpay_signature: 'f'.repeat(64) })).s).toBe(400);
    expect((await confirm(cust, o.payment.id, res)).s).toBeLessThan(300);
    expect(sql(`select payment_status from bookings where id='${b.id}'`)).toBe('paid');
    expect((await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'test' })).s).toBeLessThan(300);
    await approve(`booking_id='${b.id}'`);
    const p = await rzp('/payments/' + res.razorpay_payment_id);
    console.log('charged', p.amount / 100, 'for', o.amount, 'refunded', p.amount_refunded / 100);
    expect(p.amount_refunded).toBe(Math.round(o.amount * 100));
  });

  it('late cancel: ₹300 is kept and only the rest goes back', async () => {
    const b = await book();
    const o = await orderFor(cust, { bookingId: b.id });
    const { res } = await checkout(o, 'Success');
    expect((await confirm(cust, o.payment.id, res)).s).toBeLessThan(300);
    expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/claim`)).s).toBeLessThan(300);
    sql(`update bookings set scheduled_at=now()+interval '5 hours' where id='${b.id}'`);
    expect((await api(cust, 'PATCH', `/bookings/${b.id}/cancel`, { reason: 'test' })).s).toBeLessThan(300);
    await approve(`booking_id='${b.id}'`);
    expect((await rzp('/payments/' + res.razorpay_payment_id)).amount_refunded).toBe(Math.round((o.amount - 300) * 100));
  });

  it('paid, but the app was closed at once: Razorpay\'s own message marks it paid. Paid twice: the second comes back', async () => {
    const b = await book();
    const first = await orderFor(cust, { bookingId: b.id }), second = await orderFor(cust, { bookingId: b.id });
    const [x, y] = [(await checkout(first, 'Success')).res as Paid, (await checkout(second, 'Success')).res as Paid];
    const event = async (p: Paid) => ({ event: 'payment.captured', payload: { payment: { entity: await rzp('/payments/' + p.razorpay_payment_id) } } });
    expect((await hook(await event(x))).b.handled).toBe('payment_paid');
    expect((await hook(await event(y))).b.handled).toBe('paid_twice');
    await approve(`provider_payment_id='${y.razorpay_payment_id}'`);
    // a payment that should never have been taken comes back whole, Razorpay's own fee included
    const back = await rzp('/payments/' + y.razorpay_payment_id);
    expect(back.amount_refunded).toBe(back.amount);
    expect((await rzp('/payments/' + x.razorpay_payment_id)).amount_refunded).toBe(0);
    expect(sql(`select payment_status from bookings where id='${b.id}'`)).toBe('paid');
  });

  it('a store order is paid, cancelled and refunded', async () => {
    const [pid, vid] = sql(`select p.id||'|'||v.id from products p join product_variants v on v.product_id=p.id where p.is_active and v.stock_qty>2 and p.wc_id is not null order by p.retail_price limit 1`).split('|');
    for (const i of (await api(cust, 'GET', '/store/cart')).b.items ?? []) await api(cust, 'PATCH', `/store/cart/items/${i.id}`, { quantity: 0 });
    expect((await api(cust, 'POST', '/store/cart/items', { productId: pid, variantId: vid, quantity: 1 })).s).toBeLessThan(300);
    const order = await api(cust, 'POST', '/store/orders', { addressId: addrId, paymentMethod: 'upi' });
    expect(order.s).toBeLessThan(300);
    const o = await orderFor(cust, { orderId: order.b.id });
    const { res } = await checkout(o, 'Success');
    expect((await confirm(cust, o.payment.id, res)).s).toBeLessThan(300);
    expect(sql(`select payment_status from store_orders where id='${order.b.id}'`)).toBe('paid');
    expect((await api(cust, 'POST', `/store/orders/${order.b.id}/cancel`, { reason: 'test' })).s).toBe(200);
    await approve(`order_id='${order.b.id}'`);
    expect((await rzp('/payments/' + res.razorpay_payment_id)).amount_refunded).toBe(Math.round(o.amount * 100));
  });

  it('a partner pays commission due online', async () => {
    const id = userId(PARTNERS.ritika.phone);
    sql(`insert into partner_ledger_entries(id, partner_id, type, amount, note, created_by) values (gen_random_uuid(), '${id}', 'adjustment', 120, 'rzp-testmode', '${id}')`);
    try {
      const due = Number((await api(ritika, 'GET', '/partner/dues')).b.due);
      expect(due).toBeGreaterThanOrEqual(100);
      const o = await api(ritika, 'POST', '/partner/dues/pay-order', { amount: 100 });
      expect(o.s).toBe(201);
      const { res, text } = await checkout(o.b, 'Success');
      expect(text).toContain(PARTNERS.ritika.phone.slice(-5));
      expect((await api(ritika, 'POST', '/partner/dues/pay-confirm', { commissionPaymentId: o.b.commissionPaymentId, providerPaymentId: res.razorpay_payment_id, signature: res.razorpay_signature })).s).toBeLessThan(300);
      expect(Number((await api(ritika, 'GET', '/partner/dues')).b.due)).toBe(due - 100);
      sql(`delete from partner_ledger_entries where partner_id='${id}' and type='commission_paid' and amount=-100 and created_at>now()-interval '5 minutes'`);
    } finally { sql(`delete from partner_ledger_entries where note='rzp-testmode'`); }
  });
});
