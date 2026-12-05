// Group 1: a walker who comes online late still sees waiting walk requests, and can accept one from the list.
import { APP_CUSTOMER, PARTNERS, api, cleanupAuditBookings, login, otpLogin, preflight, resetWorld, sql, userId } from './helpers';

let cust = '', aman = '', ritika = '', amanId = '', custId = '', petId = '', addrId = '';

async function walkNow() {
  const r = await api(cust, 'POST', '/bookings/walking', { petId, durationMinutes: 30, scheduleNow: true, addressId: addrId, paymentMethod: 'cash_after_service' });
  if (r.s !== 201) throw new Error(`walk refused: ${r.s} ${JSON.stringify(r.b)}`);
  return r.b.id as string;
}
const openIds = async (token: string) => ((await api(token, 'GET', '/partner/jobs/open')).b as { bookingId: string; type: string }[]).map((j) => j.bookingId);

beforeAll(async () => {
  await preflight();
  resetWorld();
  aman = await login(PARTNERS.aman.email, PARTNERS.aman.password);
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  amanId = userId(PARTNERS.aman.phone);
  cust = await otpLogin(APP_CUSTOMER);
  custId = userId(APP_CUSTOMER);
  petId = sql(`select id from pets where customer_id='${custId}' and species='dog' and is_active limit 1`);
  addrId = sql(`select id from addresses where user_id='${custId}' and city='Lucknow' and pincode ~ '^[0-9]{6}$' limit 1`);
});
afterAll(() => { try { cleanupAuditBookings(); sql(`update bookings set status='cancelled' where type='walking' and status in ('searching_partner','accepted') and customer_id='${custId}'`); } catch { /* best effort */ } });

describe('walkers who come online late', () => {
  it('a waiting walk request is on a walker\'s open list, and "accept" from the list works (older apps call claim)', async () => {
    const id = await walkNow();
    expect(sql(`select status from bookings where id='${id}'`)).toBe('searching_partner');
    // the walker was offline when the request was sent; now opens the Jobs screen
    expect(await openIds(aman)).toContain(id);
    const claim = await api(aman, 'POST', `/partner/jobs/${id}/claim`, {});
    expect(claim.s).toBeLessThan(300);
    expect(sql(`select status||'|'||partner_id from bookings where id='${id}'`)).toBe(`accepted|${amanId}`);
    expect(sql(`select count(*) from booking_status_history where booking_id='${id}' and status='accepted'`)).toBe('1');
    // once taken it leaves everyone's list
    expect(await openIds(aman)).not.toContain(id);
    await api(cust, 'PATCH', `/bookings/${id}/cancel`, { reason: 'audit cleanup' });
  });

  it('after 30 minutes it drops off the list; a grooming-only partner never sees walks', async () => {
    const id = await walkNow();
    expect(await openIds(aman)).toContain(id);
    expect(await openIds(ritika)).not.toContain(id);
    sql(`update booking_status_history set changed_at = now() - interval '31 minutes' where booking_id='${id}' and status='searching_partner'`);
    expect(await openIds(aman)).not.toContain(id);
    // it is still waiting, only the list stopped showing it: nothing was cancelled
    expect(sql(`select status from bookings where id='${id}'`)).toBe('searching_partner');
    await api(cust, 'PATCH', `/bookings/${id}/cancel`, { reason: 'audit cleanup' });
  });

  it('a walk reserved for another walker is not listed to this one', async () => {
    const r = await api(cust, 'POST', '/bookings/walking', { petId, durationMinutes: 30, scheduleNow: true, addressId: addrId, paymentMethod: 'cash_after_service', assignmentMode: 'specific', requestedPartnerId: userId(PARTNERS.ritika.phone) });
    // Ritika only does grooming, so the server refuses to reserve a walk for her; either way Aman must not see it
    if (r.s === 201) {
      expect(await openIds(aman)).not.toContain(r.b.id);
      await api(cust, 'PATCH', `/bookings/${r.b.id}/cancel`, { reason: 'audit cleanup' });
    } else {
      expect(r.s).toBeGreaterThanOrEqual(400);
    }
  });
});
