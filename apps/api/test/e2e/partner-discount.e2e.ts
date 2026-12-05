// A partner's own discount on grooming, end to end with the mock provider and the staging website: the website takes it
// off first, the coupon and points stack on top, and the partner pays for it out of their share unless the company shares.
import {
  ADMIN, APP_CUSTOMER, PARTNERS, api, cleanupAuditBookings, istDate, login, otpLogin, preflight, resetWorld, signedApi, sql, userId, wpJson,
} from './helpers';

jest.setTimeout(300_000);

let admin = '', ritika = '', cust = '';
let custId = '', petId = '', addrId = '', pkgId = '', ritikaId = '';

const PANEL = 'connector/panel';
const by = { by: 'Test Desk', role: 'staff' };
const owner = { by: 'Test Owner', role: 'admin' };

async function slot(day: string, idx = 0) {
  const r = await api(cust, 'GET', `/grooming/slots?packageId=${pkgId}&date=${day}&addressId=${addrId}`);
  return (r.b as string[])[idx]!;
}
async function addDiscount(percent: number, partnerSharePct?: number) {
  sql(`delete from partner_discounts where partner_id='${ritikaId}'`);
  const now = Date.now();
  const r = await signedApi('POST', `${PANEL}/partners/${ritikaId}/discount`, {
    body: { percent, ...(partnerSharePct === undefined ? {} : { partnerSharePct }), startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now + 7 * 86_400_000).toISOString(), note: 'audit partner discount', ...by },
  });
  expect(r.s).toBeLessThan(300);
}
async function bookSpecific(day: string, idx: number, extra: Record<string, unknown> = {}) {
  const r = await api(cust, 'POST', '/bookings/grooming', {
    petId, packageId: pkgId, scheduledAt: await slot(day, idx), addressId: addrId, paymentMethod: 'upi',
    assignmentMode: 'specific', requestedPartnerId: ritikaId, ...extra,
  });
  if (r.s !== 201) throw new Error(`booking refused: ${r.s} ${JSON.stringify(r.b)}`);
  return r.b as { id: string; total: number | string; subtotal: number | string; wpRef: string };
}
async function pay(id: string) {
  const order = await api(cust, 'POST', '/payments/orders', { bookingId: id });
  expect(order.s).toBe(201);
  const p = await api(cust, 'PATCH', `/payments/${order.b.payment.id}/confirm`, { method: 'upi', providerPaymentId: `pay_${Date.now()}`, signature: 'mock' });
  expect(p.s).toBeLessThan(300);
}
const row = (id: string) => sql(`select coalesce(partner_discount_pct::text,'')||'|'||partner_discount_amount||'|'||partner_funded_amount||'|'||coalesce(discount_source,'')||'|'||total||'|'||coalesce(partner_share_amount::text,'')||'|'||coalesce(commission_amount::text,'') from bookings where id='${id}'`).split('|');

beforeAll(async () => {
  await preflight();
  resetWorld();
  admin = await login(ADMIN.email, ADMIN.password);
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  cust = await otpLogin(APP_CUSTOMER);
  custId = userId(APP_CUSTOMER);
  ritikaId = sql(`select id from users where phone='${PARTNERS.ritika.phone}'`);
  petId = sql(`select id from pets where customer_id='${custId}' and species='dog' and is_active limit 1`);
  addrId = sql(`select id from addresses where user_id='${custId}' and city='Lucknow' and pincode ~ '^[0-9]{6}$' limit 1`);
  pkgId = sql(`select id from grooming_packages where wp_id='pkfull'`);
  await api(admin, 'POST', '/admin/wp/sync');
  sql(`delete from coupon_redemptions where booking_id in (select id from bookings where customer_id='${custId}')`);
}, 300_000);
afterAll(() => { try { cleanupAuditBookings(); sql(`delete from partner_discounts where note like 'audit%'`); } catch { /* best effort */ } });

describe('partner discount on grooming', () => {
  it('the partner list shows the offer for grooming, and the website quote takes it off first', async () => {
    await addDiscount(10);
    const list = await api(cust, 'GET', `/bookings/partner-options?type=grooming&petId=${petId}&addressId=${addrId}`);
    expect(list.b.find((p: any) => p.partnerId === ritikaId)?.discountPct).toBe(10);

    const plain = await api(cust, 'POST', '/grooming/quote', { packageId: pkgId, addressId: addrId, petId });
    const q = await api(cust, 'POST', '/grooming/quote', { packageId: pkgId, addressId: addrId, petId, partnerId: ritikaId });
    expect(q.s).toBe(201);
    const subtotal = Number(plain.b.subtotal);
    const off = Math.round((subtotal * 10) / 100);
    expect(q.b.partnerDisc).toBe(off);
    expect(q.b.partnerPct).toBe(10);
    expect(Number(q.b.total)).toBe(subtotal - off);
    // without choosing that partner there is no discount
    expect(plain.b.partnerDisc ?? 0).toBe(0);
  });

  it('a booking with that partner carries the discount; Ritika pays all of it by default and her share drops by that much', async () => {
    await addDiscount(10);
    const b = await bookSpecific(istDate(5), 0);
    const [pct, amount, funded, source, total, , ] = row(b.id);
    const subtotal = Number(b.subtotal);
    const off = Math.round((subtotal * 10) / 100);
    expect([Number(pct), Number(amount), Number(funded), source]).toEqual([10, off, off, 'stacked']);
    expect(Number(total)).toBe(subtotal - off);
    // the website's own record holds the same discount
    expect(wpJson(`wt_rec_get( 'booking', '${b.wpRef}' )`).partnerDisc).toBe(off);

    await pay(b.id);
    expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/claim`, {})).s).toBeLessThan(300);
    const [, , , , t2, share, fee] = row(b.id);
    expect(Number(t2)).toBe(subtotal - off);
    expect(Number(fee)).toBeCloseTo(subtotal * 0.2, 1);
    expect(Number(share)).toBeCloseTo(subtotal - subtotal * 0.2 - off, 1);
  });

  it('a 70% partner share: the company pays the other 30% of the discount', async () => {
    await addDiscount(10, 70);
    const b = await bookSpecific(istDate(5), 1);
    const [, amount, funded] = row(b.id);
    expect(Number(funded)).toBeCloseTo(Number(amount) * 0.7, 2);
    await pay(b.id);
    expect((await api(ritika, 'POST', `/partner/jobs/${b.id}/claim`, {})).s).toBeLessThan(300);
    const [, , , , , share] = row(b.id);
    const subtotal = Number(b.subtotal);
    expect(Number(share)).toBeCloseTo(subtotal * 0.8 - Number(funded), 1);
  });

  it('with "find anyone" there is no partner discount', async () => {
    await addDiscount(10);
    const r = await api(cust, 'POST', '/bookings/grooming', { petId, packageId: pkgId, scheduledAt: await slot(istDate(5), 2), addressId: addrId, paymentMethod: 'upi' });
    expect(r.s).toBe(201);
    const [pct, amount, funded, source] = row(r.b.id);
    expect([amount, funded, source]).toEqual(['0.00', '0.00', '']);
    expect(pct === '' || pct === '0').toBe(true);
  });

  it('the panel keeps the split on the discount and the company-wide default applies when blank', async () => {
    sql(`update platform_settings set partner_discount_partner_pct=100 where id=1`);
    const s = await signedApi('POST', `${PANEL}/money/settings`, { body: { partnerDiscountPartnerPct: 80, ...owner } });
    expect(s.s).toBe(200);
    await addDiscount(10); // blank: takes the default
    expect(sql(`select partner_share_pct from partner_discounts where partner_id='${ritikaId}' and note like 'audit%'`)).toBe('80.00');
    const bad = await signedApi('POST', `${PANEL}/money/settings`, { body: { partnerDiscountPartnerPct: 120, ...owner } });
    expect(bad.s).toBeGreaterThanOrEqual(400);
    sql(`update platform_settings set partner_discount_partner_pct=100 where id=1`);
  });
});
